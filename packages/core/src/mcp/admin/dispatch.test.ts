import { describe, expect, it, vi } from "vitest";
import {
  createInMemoryAdminActionStore,
  type AdminActionStore,
} from "../../api/admin-actions";
import type { IdempotencyClaim, IdempotencyScope, IdempotencyStore } from "../../api/idempotency";
import type { RateLimitStorage } from "../../api/rate-limit-storage";
import type { McpCaller } from "../types";
import { handleMcpRequest } from "../server";
import type { AdminToolDeps } from "./catalogue";

/**
 * The administration plane over the real HTTP transport: claim → run → close on
 * the audit port, zod before the use case, and `withIdempotency` around the
 * write so a retry replays instead of recording the same action twice.
 */

const ADMIN_KEY: McpCaller = {
  kind: "service",
  keyId: "key-admin",
  roleCap: "super_admin",
  scopes: [
    "modules:read",
    "modules:manage",
    "modules:grant",
    "users:read",
    "invitations:read",
    "invitations:write",
    "settings:read",
    "users:deactivate",
    "maintenance:run",
  ],
};

/** A key capped at admin, and one that lost `modules:grant`. */
const LIMITED_KEY: McpCaller = {
  kind: "service",
  keyId: "key-reader",
  roleCap: "admin",
  scopes: ["users:read"],
};

const USER_ID = "11111111-1111-4111-8111-111111111111";

function memoryStorage(): RateLimitStorage {
  const counts = new Map<string, number>();
  return {
    async increment(key, _windowStart, _expiresAt, amount = 1) {
      const count = (counts.get(key) ?? 0) + amount;
      counts.set(key, count);
      return { count };
    },
  };
}

/** In-memory port with the claim/replay/conflict contract, no Postgres. */
function memoryIdempotency(): IdempotencyStore {
  const rows = new Map<
    string,
    { endpoint: string; fingerprint: string; response?: unknown; done: boolean }
  >();
  const idOf = (scope: IdempotencyScope) => `${scope.callerKind}:${scope.callerId}:${scope.key}`;
  return {
    async claim(scope, fingerprint): Promise<IdempotencyClaim> {
      const row = rows.get(idOf(scope));
      if (!row) {
        rows.set(idOf(scope), { endpoint: scope.endpoint, fingerprint, done: false });
        return { status: "claimed" };
      }
      if (row.endpoint !== scope.endpoint) return { status: "conflict", reason: "endpoint_mismatch" };
      if (row.fingerprint !== fingerprint) return { status: "conflict", reason: "payload_mismatch" };
      if (row.done) return { status: "replay", response: row.response };
      return { status: "conflict", reason: "in_flight" };
    },
    async complete(scope, fingerprint, response) {
      const row = rows.get(idOf(scope));
      if (row && row.fingerprint === fingerprint) {
        row.done = true;
        row.response = response;
      }
    },
    async release(scope, fingerprint) {
      const row = rows.get(idOf(scope));
      if (row && row.fingerprint === fingerprint && !row.done) rows.delete(idOf(scope));
    },
  };
}

/** A database that answers every statement with no rows: the empty instance. */
function emptyDb() {
  return {
    query: vi.fn(async (_sql: string, _params: unknown[] = []) => ({ rows: [] as Record<string, unknown>[] })),
  };
}

function adminDeps(overrides: Partial<AdminToolDeps> = {}): AdminToolDeps {
  const db = emptyDb();
  const actions = createInMemoryAdminActionStore();
  return {
    modules: { db, withTransaction: async (fn) => fn(db), readFile: async () => "", moduleRoot: () => "/tmp" },
    manifest: async () => null,
    invitations: {
      db,
      auth: {
        findUserByEmail: async () => null,
        createUser: async () => ({ id: USER_ID, created: false }),
        deleteUser: async () => undefined,
      },
    },
    users: { db },
    settings: { db, encryption: null, currencies: { isEnabled: async () => false } },
    maintenance: { db },
    version: "0.0.0-test",
    actions,
    ...overrides,
  };
}

function call(name: string, args: unknown) {
  return { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } };
}

const listTools = { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} };

async function send(
  body: unknown,
  options: {
    caller?: McpCaller;
    admin?: AdminToolDeps;
    idempotency?: IdempotencyStore;
    headers?: Record<string, string>;
  } = {},
): Promise<{ body: Record<string, unknown>; actions: AdminActionStore }> {
  const admin = options.admin ?? adminDeps();
  const request = new Request("http://localhost/mcp/admin", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(options.headers ?? {}),
    },
    body: JSON.stringify(body),
  });
  const response = await handleMcpRequest(
    request,
    {
      requestId: "req-admin",
      caller: options.caller ?? ADMIN_KEY,
      modules: [],
      endpoint: "mcp/admin",
      plane: "admin",
    },
    {
      rateLimitStorage: memoryStorage(),
      moduleAccess: async () => null,
      logger: () => undefined,
      idempotency: options.idempotency ?? memoryIdempotency(),
      admin,
    },
  );
  return { body: (await response.json()) as Record<string, unknown>, actions: admin.actions };
}

const rows = (actions: AdminActionStore) =>
  (actions as ReturnType<typeof createInMemoryAdminActionStore>).rows();

describe("administration plane", () => {
  it("publishes the catalogue to a super-admin key, with the argument schemas", async () => {
    const { body } = await send(listTools);
    const tools = (body.result as { tools: { name: string; inputSchema: unknown; annotations: unknown }[] })
      .tools;

    expect(tools.map((tool) => tool.name)).toContain("admin_list_users");
    expect(tools.map((tool) => tool.name)).toContain("admin_maintenance_status");
    const update = tools.find((tool) => tool.name === "admin_update_module");
    expect(update?.inputSchema).toMatchObject({ type: "object" });
    expect(update?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
  });

  it("publishes only what the key's scopes allow", async () => {
    const { body } = await send(listTools, { caller: LIMITED_KEY });
    const published = (body.result as { tools: { name: string }[] }).tools.map((tool) => tool.name);

    expect(published).toEqual(["admin_get_user", "admin_instance_status", "admin_list_users"]);
  });

  it("answers a read tool and records the audit row it caused", async () => {
    const { body, actions } = await send(call("admin_maintenance_status", {}));

    expect((body.result as { isError?: boolean }).isError).toBeUndefined();
    const [row] = rows(actions);
    expect(row).toMatchObject({
      actorKind: "service",
      actorId: "key-admin",
      actorRole: "super_admin",
      action: "maintenance.status",
      via: "mcp",
      requestId: "req-admin",
      outcome: "succeeded",
    });
    expect(row?.completedAt).toBeInstanceOf(Date);
  });

  it("completes a write tool's row with its outcome and target", async () => {
    const { body, actions } = await send(call("admin_revoke_module", { user_id: USER_ID, key: "owe-no" }));

    expect((body.result as { isError?: boolean }).isError).toBeUndefined();
    const [row] = rows(actions);
    expect(row).toMatchObject({
      action: "module.revoke",
      targetKind: "user",
      targetId: USER_ID,
      outcome: "succeeded",
    });
  });

  it("records a denied row when the arguments do not match the use case's zod", async () => {
    const { body, actions } = await send(call("admin_get_user", { user_id: "not-a-uuid" }));

    const result = body.result as { isError: boolean; structuredContent: { error: { code: string } } };
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("validation_failed");
    const [row] = rows(actions);
    expect(row).toMatchObject({ action: "user.read", outcome: "denied", errorCode: "validation_failed" });
  });

  it("records a refused use case as failed, with its code", async () => {
    const { body, actions } = await send(call("admin_get_module", { key: "nope" }));

    const result = body.result as { isError: boolean; structuredContent: { error: { code: string } } };
    expect(result.isError).toBe(true);
    const [row] = rows(actions);
    expect(row).toMatchObject({ action: "module.read", outcome: "failed", errorCode: result.structuredContent.error.code });
  });

  it("answers a tool outside the key's catalogue like an unknown one, and records the refusal", async () => {
    const { body, actions } = await send(call("admin_revoke_module", { user_id: USER_ID, key: "owe-no" }), {
      caller: LIMITED_KEY,
    });

    const content = (body.result as { content: { text: string }[] }).content;
    expect(content[0]?.text).toBe("Tool admin_revoke_module not found");
    const [row] = rows(actions);
    expect(row).toMatchObject({ action: "module.revoke", outcome: "denied", errorCode: "insufficient_scope" });
  });

  it("replays a retried write instead of repeating it or recording it twice", async () => {
    const admin = adminDeps();
    const idempotency = memoryIdempotency();
    const first = await send(call("admin_revoke_module", { user_id: USER_ID, key: "owe-no" }), {
      admin,
      idempotency,
      headers: { "idempotency-key": "retry-1" },
    });
    const query = admin.modules.db.query as unknown as ReturnType<typeof vi.fn>;
    const queries = query.mock.calls.length;
    const second = await send(call("admin_revoke_module", { user_id: USER_ID, key: "owe-no" }), {
      admin,
      idempotency,
      headers: { "idempotency-key": "retry-1" },
    });

    // The replay answers from the store: the use case never runs again.
    expect(query.mock.calls.length).toBe(queries);
    expect((second.body.result as { structuredContent: unknown }).structuredContent).toEqual(
      (first.body.result as { structuredContent: unknown }).structuredContent,
    );
    expect(rows(admin.actions)).toHaveLength(1);
  });

  it("answers no tool when the plane was not wired, instead of running one unaudited", async () => {
    const request = new Request("http://localhost/mcp/admin", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify(call("admin_maintenance_status", {})),
    });
    const response = await handleMcpRequest(
      request,
      { requestId: "req-admin", caller: ADMIN_KEY, modules: [], endpoint: "mcp/admin", plane: "admin" },
      { rateLimitStorage: memoryStorage(), moduleAccess: async () => null, logger: () => undefined },
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect((body.result as { content: { text: string }[] }).content[0]?.text).toBe(
      "Tool admin_maintenance_status not found",
    );
  });
});
