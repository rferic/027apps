import { describe, expect, it } from "vitest";
import type { QueryClient } from "../api/rate-limit-storage";
import {
  listOauthGrants,
  normalizeGrantScopes,
  oauthGrantScopes,
  revokeOauthGrant,
  saveOauthGrant,
} from "./grants";

interface Call {
  sql: string;
  params: unknown[];
}

function fakeDb(rows: Record<string, unknown>[] = []): { db: QueryClient; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    db: {
      async query(sql, params = []) {
        calls.push({ sql, params });
        return { rows };
      },
    },
  };
}

describe("normalizeGrantScopes", () => {
  it("keeps non-empty strings once, in order", () => {
    expect(normalizeGrantScopes([" todo:read ", "todo:read", "", 7, "owe-no:read"])).toEqual([
      "todo:read",
      "owe-no:read",
    ]);
  });

  it("answers [] for anything that is not an array", () => {
    for (const value of [null, undefined, "todo:read", {}, 3]) {
      expect(normalizeGrantScopes(value)).toEqual([]);
    }
  });
});

describe("oauthGrantScopes", () => {
  it("reads only the active grant of that user and client", async () => {
    const { db, calls } = fakeDb([{ scopes: ["todo:read"] }]);

    await expect(oauthGrantScopes(db, "user-1", "client-1")).resolves.toEqual(["todo:read"]);
    expect(calls[0]!.sql).toContain("revoked_at is null");
    expect(calls[0]!.params).toEqual(["user-1", "client-1"]);
  });

  it("is no grant ([]) when the row does not exist, never an error", async () => {
    const { db } = fakeDb([]);
    await expect(oauthGrantScopes(db, "user-1", "client-1")).resolves.toEqual([]);
  });

  it("ignores a malformed scopes value instead of trusting it", async () => {
    const { db } = fakeDb([{ scopes: "todo:read" }]);
    await expect(oauthGrantScopes(db, "user-1", "client-1")).resolves.toEqual([]);
  });
});

describe("saveOauthGrant", () => {
  it("upserts the chosen scopes and reactivates a revoked grant", async () => {
    const { db, calls } = fakeDb();

    await saveOauthGrant(db, "user-1", "client-1", ["todo:read", "todo:read", "owe-no:read_write"]);

    expect(calls[0]!.sql).toContain("on conflict (user_id, client_id)");
    expect(calls[0]!.sql).toContain("revoked_at = null");
    // `created_at` is not touched: the connection's start date stays.
    expect(calls[0]!.sql).not.toContain("created_at =");
    expect(calls[0]!.params).toEqual([
      "user-1",
      "client-1",
      JSON.stringify(["todo:read", "owe-no:read_write"]),
    ]);
  });
});

describe("revokeOauthGrant", () => {
  it("marks the active row and reports whether it closed one", async () => {
    const active = fakeDb([{ revoked_at: new Date() }]);
    await expect(revokeOauthGrant(active.db, "user-1", "client-1")).resolves.toBe(true);
    expect(active.calls[0]!.sql).toContain("set revoked_at = now()");
    expect(active.calls[0]!.sql).toContain("revoked_at is null");

    const missing = fakeDb([]);
    await expect(revokeOauthGrant(missing.db, "user-1", "client-1")).resolves.toBe(false);
  });
});

describe("listOauthGrants", () => {
  it("lists only active grants of the user, newest first", async () => {
    const { db, calls } = fakeDb([
      { client_id: "client-1", scopes: ["todo:read"], created_at: new Date("2026-12-01T10:00:00Z") },
      { client_id: "client-2", scopes: [], created_at: "2026-11-20T09:00:00Z" },
    ]);

    await expect(listOauthGrants(db, "user-1")).resolves.toEqual([
      { clientId: "client-1", scopes: ["todo:read"], createdAt: "2026-12-01T10:00:00.000Z" },
      { clientId: "client-2", scopes: [], createdAt: "2026-11-20T09:00:00Z" },
    ]);
    expect(calls[0]!.sql).toContain("revoked_at is null");
    expect(calls[0]!.sql).toContain("order by created_at desc");
    expect(calls[0]!.params).toEqual(["user-1"]);
  });
});
