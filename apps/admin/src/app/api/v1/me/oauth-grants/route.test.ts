import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { DELETE } from "./[clientId]/route";
import { GET } from "./route";

/**
 * The native app's Connections screen, through the real route handlers.
 *
 * The door, the grant domain (`listOauthGrants` / `revokeOauthGrant`) and the
 * envelope are the ones every `/api/v1/me` route uses; only the pool and the
 * authorization server are faked. Three contract points this file exists for: a
 * member sees only their own grants, a revoke is idempotent, and another
 * member's grant is never read or closed.
 */

const ANA = "11111111-1111-4111-8111-111111111111";
const LUIS = "22222222-2222-4222-8222-222222222222";
const ANA_CLAUDE = "claude-desktop";
const ANA_OPENAI = "openai-connector";
const LUIS_CLAUDE = "luis-claude-client";

interface GrantRow {
  user_id: string;
  client_id: string;
  scopes: unknown;
  created_at: Date;
  revoked_at: Date | null;
}

const state = vi.hoisted(() => ({
  caller: {} as unknown,
  rows: [] as Array<{
    user_id: string;
    client_id: string;
    scopes: unknown;
    created_at: Date;
    revoked_at: Date | null;
  }>,
}));

/** The two statements `grants.ts` issues, over an in-memory table. */
function fakeDb() {
  return {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("from public.oauth_grants")) {
        const [userId] = params as [string];
        return {
          rows: state.rows
            .filter((row) => row.user_id === userId && row.revoked_at === null)
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
            .map((row) => ({
              client_id: row.client_id,
              scopes: row.scopes,
              created_at: row.created_at,
            })),
        };
      }
      if (sql.includes("update public.oauth_grants")) {
        const [userId, clientId] = params as [string, string];
        const row = state.rows.find(
          (candidate) =>
            candidate.user_id === userId &&
            candidate.client_id === clientId &&
            candidate.revoked_at === null,
        );
        if (!row) return { rows: [] };
        row.revoked_at = new Date("2026-12-10T12:00:00.000Z");
        return { rows: [{ revoked_at: row.revoked_at }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => state.caller,
    deps: {
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: fakeDb() },
  }),
}));

vi.mock("@/lib/mcp/module-info", () => ({
  mcpModuleInfos: async () => [
    { key: "todo", slug: "todo", name: "NotNow", description: "" },
    { key: "owe-no", slug: "owe-no", name: "OweNo", description: "" },
  ],
}));

vi.mock("@/lib/oauth-clients", () => ({
  oauthClientNames: async () =>
    new Map([
      [ANA_CLAUDE, "Claude Desktop"],
      [ANA_OPENAI, "ChatGPT"],
      [LUIS_CLAUDE, "Luis Claude"],
    ]),
}));

const session = (userId: string): Caller => ({ kind: "session", userId, role: "user" });

function list(userId: string): Promise<Response> {
  state.caller = session(userId);
  return GET(new Request("http://local/api/v1/me/oauth-grants?locale=es"));
}

function revoke(userId: string, clientId: string, token = "ana-access-token"): Promise<Response> {
  state.caller = session(userId);
  return DELETE(
    new Request(`http://local/api/v1/me/oauth-grants/${clientId}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    }),
    { params: Promise.resolve({ clientId }) },
  );
}

interface GrantBody {
  grants: Array<{
    client_id: string;
    client_name: string;
    created_at: string;
    modules: Array<{ key: string; name: string; access: string }>;
  }>;
}

const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));

function grant(overrides: Partial<GrantRow> & Pick<GrantRow, "user_id" | "client_id">): GrantRow {
  return {
    scopes: [],
    created_at: new Date("2026-11-01T08:00:00.000Z"),
    revoked_at: null,
    ...overrides,
  };
}

beforeEach(() => {
  state.rows = [
    grant({
      user_id: ANA,
      client_id: ANA_CLAUDE,
      scopes: ["todo:read", "owe-no:read_write"],
      created_at: new Date("2026-12-01T10:00:00.000Z"),
    }),
    grant({
      user_id: ANA,
      client_id: ANA_OPENAI,
      scopes: ["openid", "profile"],
      created_at: new Date("2026-11-20T09:00:00.000Z"),
    }),
    grant({ user_id: LUIS, client_id: LUIS_CLAUDE, scopes: ["todo:read"] }),
    grant({
      user_id: ANA,
      client_id: "revoked-already",
      scopes: ["todo:read"],
      revoked_at: new Date("2026-10-02T08:00:00.000Z"),
    }),
  ];
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
});

describe("GET /api/v1/me/oauth-grants", () => {
  it("lists only the caller's active grants, newest first, with names and modules", async () => {
    const response = await list(ANA);

    expect(response.status).toBe(200);
    const body = (await response.json()) as GrantBody;
    expect(body.grants.map((entry) => entry.client_id)).toEqual([ANA_CLAUDE, ANA_OPENAI]);
    expect(body.grants[0]).toEqual({
      client_id: ANA_CLAUDE,
      client_name: "Claude Desktop",
      created_at: "2026-12-01T10:00:00.000Z",
      modules: [
        { key: "todo", name: "NotNow", access: "read" },
        { key: "owe-no", name: "OweNo", access: "read_write" },
      ],
    });
    // A connection with no module scope still appears: it can sign in.
    expect(body.grants[1]?.modules).toEqual([]);
  });

  it("never shows another member's grants", async () => {
    const body = (await (await list(LUIS)).json()) as GrantBody;

    expect(body.grants.map((entry) => entry.client_id)).toEqual([LUIS_CLAUDE]);
  });

  it("rejects an unknown locale instead of answering in English", async () => {
    state.caller = session(ANA);
    const response = await GET(new Request("http://local/api/v1/me/oauth-grants?locale=xx"));

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "validation_failed",
    );
  });

  it("refuses a delegated key: a connection is the member's own", async () => {
    state.caller = {
      kind: "delegated",
      keyId: "key-1",
      scopes: ["profile:read"],
      roleCap: "user",
      userId: ANA,
    } satisfies Caller;

    const response = await GET(new Request("http://local/api/v1/me/oauth-grants"));

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "insufficient_scope",
    );
  });
});

describe("DELETE /api/v1/me/oauth-grants/{clientId}", () => {
  it("marks the grant revoked, ends it at Supabase and answers 204", async () => {
    const response = await revoke(ANA, ANA_CLAUDE);

    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(
      state.rows.find((row) => row.client_id === ANA_CLAUDE)?.revoked_at,
    ).not.toBeNull();
    // The revoke acts as the caller: the door's own bearer reaches the server.
    expect(fetchMock).toHaveBeenCalledWith(
      `https://project.supabase.co/auth/v1/user/oauth/grants?client_id=${ANA_CLAUDE}`,
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({ Authorization: "Bearer ana-access-token" }),
      }),
    );
    // The list no longer carries it.
    const body = (await (await list(ANA)).json()) as GrantBody;
    expect(body.grants.map((entry) => entry.client_id)).toEqual([ANA_OPENAI]);
  });

  it("is idempotent: a second revoke still answers 204 and leaves the grant revoked", async () => {
    expect((await revoke(ANA, ANA_CLAUDE)).status).toBe(204);
    const revokedAt = state.rows.find((row) => row.client_id === ANA_CLAUDE)?.revoked_at;

    const second = await revoke(ANA, ANA_CLAUDE);

    expect(second.status).toBe(204);
    expect(state.rows.find((row) => row.client_id === ANA_CLAUDE)?.revoked_at).toBe(revokedAt);
  });

  it("never revokes another member's grant", async () => {
    const response = await revoke(LUIS, ANA_CLAUDE, "luis-access-token");

    // No existence leak: the update simply matches nothing for Luis.
    expect(response.status).toBe(204);
    expect(state.rows.find((row) => row.client_id === ANA_CLAUDE)?.revoked_at).toBeNull();
  });

  it("rejects a client id that is not one", async () => {
    const response = await revoke(ANA, "not/%20a%20client");

    expect(response.status).toBe(400);
    expect(state.rows.find((row) => row.client_id === ANA_CLAUDE)?.revoked_at).toBeNull();
  });
});
