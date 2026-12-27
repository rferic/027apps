import { createECDH } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { QueryClient } from "../api/rate-limit-storage";
import type { Caller } from "../api/types";
import { registerDeviceSchema } from "./api";
import {
  registerDevice,
  revokeWebPushSubscription,
  type DevicesDeps,
} from "./service";

const SESSION: Caller = { kind: "session", userId: "u-1", role: "user" };

const UA_KEYS = createECDH("prime256v1");
UA_KEYS.generateKeys();

function userAgentPublicKey(): string {
  return UA_KEYS.getPublicKey().toString("base64url");
}

const SUBSCRIPTION = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  expirationTime: null,
  keys: {
    p256dh: userAgentPublicKey(),
    auth: Buffer.alloc(16, 3).toString("base64url"),
  },
};

const CANONICAL = JSON.stringify({
  endpoint: SUBSCRIPTION.endpoint,
  keys: { p256dh: SUBSCRIPTION.keys.p256dh, auth: SUBSCRIPTION.keys.auth },
});

interface Recorded {
  sql: string;
  params: unknown[];
}

function harness(rows: Record<string, unknown>[] = []) {
  const queries: Recorded[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params });
      if (sql.includes("insert into public.devices")) {
        return {
          rows: [
            {
              id: "d-1",
              user_id: "u-1",
              platform: "web",
              push_token: params[2] ?? null,
              push_enabled: true,
              last_seen_at: "2026-12-26T10:00:00.000Z",
              revoked_at: null,
              created_at: "2026-12-26T10:00:00.000Z",
            },
          ],
        };
      }
      if (sql.includes("from public.devices")) return { rows };
      return { rows: [] };
    },
  };
  return { queries, deps: { db } as DevicesDeps };
}

describe("web push subscription as a device platform", () => {
  it("registers the web subscription canonically and re-enables it", async () => {
    const h = harness();

    const device = await registerDevice(h.deps, SESSION, {
      platform: "web",
      push_token: JSON.stringify(SUBSCRIPTION),
    });

    expect(device.platform).toBe("web");
    expect(device.push_enabled).toBe(true);
    const insert = h.queries.find((query) => query.sql.includes("insert into public.devices"));
    expect(insert?.params).toEqual(["u-1", "web", CANONICAL]);
    expect(insert?.sql).toContain("push_enabled");
  });

  it("refuses a web registration without a valid subscription", async () => {
    const h = harness();

    await expect(
      registerDevice(h.deps, SESSION, { platform: "web", push_token: "not-a-subscription" }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    await expect(
      registerDevice(h.deps, SESSION, { platform: "web" }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    expect(h.queries).toHaveLength(0);

    const offCurve = {
      ...SUBSCRIPTION,
      keys: {
        ...SUBSCRIPTION.keys,
        p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"),
      },
    };
    await expect(
      registerDevice(h.deps, SESSION, { platform: "web", push_token: JSON.stringify(offCurve) }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    const foreign = { ...SUBSCRIPTION, endpoint: "https://attacker.example/collect" };
    await expect(
      registerDevice(h.deps, SESSION, { platform: "web", push_token: JSON.stringify(foreign) }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    expect(h.queries).toHaveLength(0);
  });

  it("accepts web in the API schema without changing the native platforms", () => {
    expect(registerDeviceSchema.safeParse({ platform: "web", push_token: CANONICAL }).success).toBe(true);
    expect(registerDeviceSchema.safeParse({ platform: "android", push_token: "fcm-token-1" }).success).toBe(true);
    expect(registerDeviceSchema.safeParse({ platform: "desktop" }).success).toBe(false);
  });

  it("revokes only the caller's web device whose subscription endpoint matches", async () => {
    const other = JSON.stringify({
      endpoint: "https://fcm.googleapis.com/fcm/send/other",
      keys: SUBSCRIPTION.keys,
    });
    const h = harness([
      { id: "d-1", push_token: CANONICAL },
      { id: "d-2", push_token: other },
    ]);

    await revokeWebPushSubscription(h.deps, SESSION, SUBSCRIPTION.endpoint);

    const select = h.queries.find((query) => query.sql.includes("from public.devices"));
    expect(select?.params).toEqual(["u-1"]);
    expect(select?.sql).toContain("platform = 'web'");
    const updates = h.queries.filter((query) => query.sql.includes("set revoked_at = now()"));
    expect(updates).toHaveLength(1);
    expect(updates[0]?.params).toEqual(["d-1"]);
  });

  it("is an idempotent no-op for an unknown endpoint and refuses malformed input", async () => {
    const h = harness([{ id: "d-1", push_token: CANONICAL }]);

    await revokeWebPushSubscription(h.deps, SESSION, "https://push.example.test/subscriptions/gone");
    expect(h.queries.filter((query) => query.sql.includes("set revoked_at"))).toHaveLength(0);

    await expect(
      revokeWebPushSubscription(h.deps, SESSION, "http://push.example.test/subscriptions/abc"),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });

  it("never lets a service key unsubscribe a person's browser", async () => {
    const h = harness([{ id: "d-1", push_token: CANONICAL }]);
    const service: Caller = { kind: "service", keyId: "k", scopes: ["devices:write"], roleCap: "admin" };
    await expect(
      revokeWebPushSubscription(h.deps, service, SUBSCRIPTION.endpoint),
    ).rejects.toMatchObject({ code: "insufficient_scope" });
    expect(h.queries).toHaveLength(0);
  });
});
