import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { POST as createAccountRoute } from "./route";

/**
 * Creating a shared account from the panel: the app/PWA contract keeps the
 * caller as owner, while a panel admin may name another existing user as the
 * owner. The route runs the real use case over an in-memory database so the
 * membership, audit row and idempotency replay are all observed together.
 */

const ADMIN = "33333333-3333-4333-8333-444444444444";
const SUPER_ADMIN = "33333333-3333-4333-8333-555555555555";
const USER = "33333333-3333-4333-8333-666666666666";
const ANA = "33333333-3333-4333-8333-777777777777";
const BOB = "33333333-3333-4333-8333-888888888888";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const CREATE_TIME = "2026-12-15T10:00:00.000Z";

interface Statement {
  sql: string;
  params: unknown[];
}

interface StoredAccount {
  id: string;
  name: string;
  base_currency: string;
  created_by: string | null;
}

interface StoredMember {
  account_id: string;
  user_id: string;
  role: string;
  state: string;
}

interface StoredEvent {
  account_id: string;
  member_id: string;
  action: string;
  actor_id: string;
  detail: Record<string, unknown>;
}

interface IdempotencyRow {
  endpoint: string;
  request_hash: string;
  status: "pending" | "completed";
  response?: unknown;
}

const accountsByEmail = new Map<string, string>([
  ["admin@example.com", ADMIN],
  ["super@example.com", SUPER_ADMIN],
  ["user@example.com", USER],
  ["ana@example.com", ANA],
  ["bob@example.com", BOB],
]);

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  statements: [] as Statement[],
  accounts: [] as StoredAccount[],
  members: [] as StoredMember[],
  events: [] as StoredEvent[],
  idempotency: new Map<string, IdempotencyRow>(),
}));

// One fake router for every query the route and its idempotency store issue.
// eslint-disable-next-line complexity
function query(sql: string, params: unknown[] = []): { rows: Record<string, unknown>[] } {
  infra.statements.push({ sql, params });
  if (sql.includes("INSERT INTO public.api_idempotency")) {
    const key = `${String(params[0])}:${String(params[1])}:${String(params[2])}`;
    if (infra.idempotency.has(key)) return { rows: [] };
    infra.idempotency.set(key, {
      endpoint: String(params[3]),
      request_hash: String(params[4]),
      status: "pending",
    });
    return { rows: [{ key: params[2] }] };
  }
  if (sql.includes("SELECT endpoint, request_hash, status, response")) {
    const key = `${String(params[0])}:${String(params[1])}:${String(params[2])}`;
    const row = infra.idempotency.get(key);
    return {
      rows: row
        ? [
            {
              endpoint: row.endpoint,
              request_hash: row.request_hash,
              status: row.status,
              response: row.response,
              created_at: CREATE_TIME,
            },
          ]
        : [],
    };
  }
  if (sql.includes("make_interval(hours")) return { rows: [] };
  if (sql.includes("SET status = 'completed'")) {
    const key = `${String(params[0])}:${String(params[1])}:${String(params[2])}`;
    const row = infra.idempotency.get(key);
    if (row && row.request_hash === String(params[3])) {
      row.status = "completed";
      row.response = JSON.parse(String(params[4]));
    }
    return { rows: [] };
  }
  if (sql.includes("DELETE FROM public.api_idempotency")) {
    const key = `${String(params[0])}:${String(params[1])}:${String(params[2])}`;
    const row = infra.idempotency.get(key);
    if (row && row.request_hash === String(params[3])) infra.idempotency.delete(key);
    return { rows: [] };
  }
  if (sql.includes("from public.currencies where code")) {
    return { rows: [{ enabled: true }] };
  }
  if (sql.includes("from auth.users")) {
    const email = String(params[0]).toLowerCase();
    const id = accountsByEmail.get(email);
    return { rows: id ? [{ id }] : [] };
  }
  if (sql.includes("insert into module_finances.accounts")) {
    const account: StoredAccount = {
      id: ACCOUNT,
      name: String(params[0]),
      base_currency: String(params[1]),
      created_by: String(params[2]),
    };
    infra.accounts.push(account);
    return {
      rows: [
        {
          ...account,
          archived_at: null,
          created_at: CREATE_TIME,
          updated_at: CREATE_TIME,
        },
      ],
    };
  }
  if (sql.includes("insert into module_finances.members")) {
    infra.members.push({
      account_id: String(params[0]),
      user_id: String(params[1]),
      role: "owner",
      state: "active",
    });
    return { rows: [{ id: MEMBER }] };
  }
  if (sql.includes("insert into module_finances.member_events")) {
    infra.events.push({
      account_id: String(params[0]),
      member_id: String(params[1]),
      action: "added",
      actor_id: String(params[2]),
      detail: JSON.parse(String(params[3])) as Record<string, unknown>,
    });
    return { rows: [] };
  }
  throw new Error(`unexpected query: ${sql}`);
}

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query }, encryption: null },
  }),
  runInTransaction: async <T,>(fn: (client: { query: typeof query }) => Promise<T>) =>
    fn({ query }),
}));

function currentCaller(userId: string, role: "user" | "admin" | "super_admin"): Caller {
  return { kind: "session", userId, role };
}

function payload(body: unknown, key: string | null = "create-key"): Request {
  return new Request("http://localhost/api/v1/finances/accounts", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(key ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });
}

function inserts(): Statement[] {
  return infra.statements.filter((entry) => /^insert into module_finances/i.test(entry.sql.trim()));
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = currentCaller(USER, "user");
  infra.scopes = ["finances:read", "finances:read_write"];
  infra.statements.length = 0;
  infra.accounts.length = 0;
  infra.members.length = 0;
  infra.events.length = 0;
  infra.idempotency.clear();
});

describe("POST /api/v1/finances/accounts", () => {
  it("keeps the caller as owner when owner_email is omitted", async () => {
    const response = await createAccountRoute(
      payload({ name: "Familia", base_currency: "EUR" }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { account: Record<string, unknown> };
    expect(body.account).toMatchObject({
      id: ACCOUNT,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
      is_member: true,
      orphaned: false,
      created_by: USER,
    });
    expect(infra.accounts).toEqual([
      { id: ACCOUNT, name: "Familia", base_currency: "EUR", created_by: USER },
    ]);
    expect(infra.members).toEqual([
      { account_id: ACCOUNT, user_id: USER, role: "owner", state: "active" },
    ]);
    expect(infra.events).toHaveLength(1);
    expect(infra.events[0]).toMatchObject({
      account_id: ACCOUNT,
      member_id: MEMBER,
      action: "added",
      actor_id: USER,
      detail: { role_after: "owner" },
    });
    expect(infra.statements.some((entry) => entry.sql.includes("from auth.users"))).toBe(false);
  });

  it("keeps the caller as owner when owner_email matches the caller's own email", async () => {
    const response = await createAccountRoute(
      payload({ name: "Familia", base_currency: "EUR", owner_email: "User@Example.com" }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { account: Record<string, unknown> };
    expect(body.account).toMatchObject({ role: "owner", is_member: true, created_by: USER });
    expect(infra.members).toEqual([
      { account_id: ACCOUNT, user_id: USER, role: "owner", state: "active" },
    ]);
  });

  it.each([
    ["admin", ADMIN],
    ["super_admin", SUPER_ADMIN],
  ] as const)(
    "lets a panel %s create the account for another existing user as its owner",
    async (role, actorId) => {
      infra.caller = currentCaller(actorId, role);
      const response = await createAccountRoute(
        payload({ name: "Casa de Ana", base_currency: "EUR", owner_email: "Ana@Example.com" }),
      );
      expect(response.status).toBe(201);
      const body = (await response.json()) as { account: Record<string, unknown> };
      expect(body.account).toMatchObject({
        name: "Casa de Ana",
        base_currency: "EUR",
        role: null,
        is_member: false,
        orphaned: false,
        created_by: actorId,
      });
      expect(infra.accounts).toEqual([
        { id: ACCOUNT, name: "Casa de Ana", base_currency: "EUR", created_by: actorId },
      ]);
      expect(infra.members).toEqual([
        { account_id: ACCOUNT, user_id: ANA, role: "owner", state: "active" },
      ]);
      expect(infra.members.some((member) => member.user_id === actorId)).toBe(false);
      expect(infra.events).toEqual([
        {
          account_id: ACCOUNT,
          member_id: MEMBER,
          action: "added",
          actor_id: actorId,
          detail: { role_after: "owner" },
        },
      ]);
    },
  );

  it("rejects a normal user naming another owner without creating rows", async () => {
    const existing = await createAccountRoute(
      payload({ name: "Casa", base_currency: "EUR", owner_email: "ana@example.com" }),
    );
    expect(existing.status).toBe(403);
    const body = (await existing.json()) as { error: { code: string } };
    expect(body.error.code).toBe("forbidden");
    expect(inserts()).toHaveLength(0);
    expect(infra.accounts).toHaveLength(0);
    expect(infra.members).toHaveLength(0);
    expect(infra.events).toHaveLength(0);

    const missing = await createAccountRoute(
      payload(
        { name: "Casa", base_currency: "EUR", owner_email: "nobody@example.com" },
        "create-key-2",
      ),
    );
    expect(missing.status).toBe(403);
    expect(inserts()).toHaveLength(0);
    expect(infra.accounts).toHaveLength(0);
  });

  it("fails clearly when an admin names an email with no active account", async () => {
    infra.caller = currentCaller(ADMIN, "admin");
    const response = await createAccountRoute(
      payload({ name: "Casa", base_currency: "EUR", owner_email: "nobody@example.com" }),
    );
    expect(response.status).toBe(404);
    const body = (await response.json()) as {
      error: { code: string; message: string; details?: { reason?: string } };
    };
    expect(body.error.code).toBe("not_found");
    expect(body.error.message).toBe("Resource not found");
    expect(body.error.details?.reason).toBe("owner_not_found");
    expect(infra.accounts).toHaveLength(0);
    expect(infra.members).toHaveLength(0);
  });

  it("rejects a malformed owner email before creating anything", async () => {
    infra.caller = currentCaller(ADMIN, "admin");
    const response = await createAccountRoute(
      payload({ name: "Casa", base_currency: "EUR", owner_email: "not-an-email" }),
    );
    expect(response.status).toBe(400);
    expect(infra.accounts).toHaveLength(0);
  });

  it("replays an idempotent request without duplicating the account or membership", async () => {
    infra.caller = currentCaller(ADMIN, "admin");
    const body = { name: "Casa de Ana", base_currency: "EUR", owner_email: "ana@example.com" };
    const first = await createAccountRoute(payload(body, "same-key"));
    const second = await createAccountRoute(payload(body, "same-key"));
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstBody = (await first.json()) as { account: Record<string, unknown> };
    const secondBody = (await second.json()) as { account: Record<string, unknown> };
    expect(secondBody).toEqual(firstBody);
    expect(infra.accounts).toHaveLength(1);
    expect(infra.members).toHaveLength(1);
    expect(infra.events).toHaveLength(1);

    const differentOwner = await createAccountRoute(
      payload({ ...body, owner_email: "bob@example.com" }, "same-key"),
    );
    expect(differentOwner.status).toBe(409);
    expect(infra.accounts).toHaveLength(1);
  });
});
