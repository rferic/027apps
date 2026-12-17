import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { IdempotencyStore } from "@027apps/core/api/idempotency.js";
import {
  addBankAccount,
  archiveAccount,
  assignOwner,
  createAccount,
  listAccountsForPanel,
  listBankAccounts,
  setBankAccountReminder,
} from "./accounts";

const USER = "33333333-3333-4333-8333-333333333333";
const ADMIN = "33333333-3333-4333-8333-444444444444";
const OTHER = "33333333-3333-4333-8333-777777777777";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-15T10:00:00.000Z");

interface Statement {
  sql: string;
  params: unknown[];
}

function accountRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: ACCOUNT,
    name: "Familia",
    base_currency: "EUR",
    created_by: USER,
    archived_at: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    role: "owner",
    orphaned: false,
    ...overrides,
  };
}

function bankRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: BANK,
    account_id: ACCOUNT,
    name: "Cuenta nómina",
    institution: "Banco",
    kind: "checking",
    currency: "EUR",
    iban_last4: "1234",
    archived_at: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function fakeDb(options: {
  accounts?: Record<string, unknown>[];
  banks?: Record<string, unknown>[];
  accountRow?: Record<string, unknown> | null;
  membershipRole?: string | null;
  accountArchived?: boolean;
  currencyEnabled?: boolean;
  owners?: number;
  userFound?: boolean;
  resolvedUserId?: string;
  existingMember?: Record<string, unknown> | null;
  duplicateBank?: boolean;
} = {}): { db: QueryClient; statements: Statement[] } {
  const statements: Statement[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from public.currencies")) {
        return { rows: options.currencyEnabled === false ? [] : [{ enabled: true }] };
      }
      if (sql.includes("select a.id, a.base_currency, a.archived_at, m.role")) {
        return {
          rows: options.membershipRole
            ? [
                {
                  id: ACCOUNT,
                  base_currency: "EUR",
                  archived_at: options.accountArchived ? "2026-12-02T10:00:00.000Z" : null,
                  role: options.membershipRole,
                },
              ]
            : [],
        };
      }
      if (sql.includes("select a.id, a.archived_at, m.role")) {
        return {
          rows: options.membershipRole
            ? [
                {
                  id: ACCOUNT,
                  archived_at: options.accountArchived ? "2026-12-02T10:00:00.000Z" : null,
                  role: options.membershipRole,
                },
              ]
            : [],
        };
      }
      if (sql.includes("from module_finances.accounts a")) {
        if (sql.includes("where a.id = $1")) {
          const row =
            options.accounts?.[0] ??
            (options.accountRow === undefined ? accountRow() : options.accountRow);
          return { rows: row ? [row] : [] };
        }
        return { rows: options.accounts ?? [accountRow()] };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        return { rows: options.banks ?? [bankRow()] };
      }
      if (sql.includes("from module_finances.members m") || sql.includes("from module_finances.members\n      where")) {
        return { rows: options.membershipRole ? [{ role: options.membershipRole }] : [] };
      }
      if (sql.includes("select 1 from module_finances.members")) {
        return { rows: options.membershipRole ? [{ "?column?": 1 }] : [] };
      }
      if (sql.includes("select count(*)::int as total") && sql.includes("role = 'owner'")) {
        return { rows: [{ total: options.owners ?? 1 }] };
      }
      if (sql.includes("select id, archived_at from module_finances.accounts")) {
        return { rows: [{ id: ACCOUNT, archived_at: null }] };
      }
      if (sql.includes("select u.id") && sql.includes("from auth.users")) {
        if (options.userFound === false) return { rows: [] };
        return { rows: [{ id: options.resolvedUserId ?? USER }] };
      }
      if (sql.includes("select id, role, state") && sql.includes("from module_finances.members")) {
        return { rows: options.existingMember ? [options.existingMember] : [] };
      }
      if (sql.includes("insert into module_finances.accounts")) {
        return {
          rows: [
            {
              id: ACCOUNT,
              name: params[0],
              base_currency: params[1],
              created_by: params[2],
              archived_at: null,
              created_at: NOW.toISOString(),
              updated_at: NOW.toISOString(),
            },
          ],
        };
      }
      if (sql.includes("insert into module_finances.bank_accounts")) {
        if (options.duplicateBank) {
          const error = Object.assign(new Error("duplicate"), { code: "23505" });
          throw error;
        }
        return { rows: [bankRow()] };
      }
      if (sql.includes("insert into module_finances.member_events")) return { rows: [] };
      if (sql.includes("insert into module_finances.members")) {
        return { rows: [{ id: "55555555-5555-4555-8555-555555555555" }] };
      }
      if (sql.includes("update module_finances.accounts")) return { rows: [] };
      if (sql.includes("update module_finances.members")) return { rows: [] };
      if (sql.includes("pg_advisory_xact_lock")) return { rows: [] };
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

async function domainError(run: () => Promise<unknown>): Promise<DomainError> {
  return run().then(
    () => {
      throw new Error("expected a DomainError");
    },
    (error: unknown) => {
      if (error instanceof DomainError) return error;
      throw error;
    },
  );
}

function memoryIdempotency(): IdempotencyStore {
  const rows = new Map<string, { fingerprint: string; response?: unknown }>();
  return {
    async claim(scope, fingerprint) {
      const at = `${scope.callerKind}:${scope.callerId}:${scope.endpoint}:${scope.key}`;
      const existing = rows.get(at);
      if (!existing) {
        rows.set(at, { fingerprint });
        return { status: "claimed" };
      }
      if (existing.fingerprint !== fingerprint) {
        return { status: "conflict", reason: "payload_mismatch" };
      }
      if ("response" in existing) return { status: "replay", response: existing.response };
      return { status: "conflict", reason: "in_flight" };
    },
    async complete(scope, fingerprint, response) {
      const at = `${scope.callerKind}:${scope.callerId}:${scope.endpoint}:${scope.key}`;
      if (rows.get(at)?.fingerprint === fingerprint) rows.set(at, { fingerprint, response });
    },
    async release(scope, fingerprint) {
      const at = `${scope.callerKind}:${scope.callerId}:${scope.endpoint}:${scope.key}`;
      if (rows.get(at)?.fingerprint === fingerprint) rows.delete(at);
    },
  };
}

describe("accounts use cases", () => {
  it("lists accounts through active membership with their bank accounts", async () => {
    const { db, statements } = fakeDb();
    const accounts = await listAccountsForPanel({ db }, USER);
    expect(accounts).toEqual([
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner",
        is_member: true,
        orphaned: false,
        created_by: USER,
        archived_at: null,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
        bank_accounts: [
          {
            id: BANK,
            account_id: ACCOUNT,
            name: "Cuenta nómina",
            institution: "Banco",
            kind: "checking",
            currency: "EUR",
            iban_last4: "1234",
            statement_reminder_enabled: true,
            archived_at: null,
            created_at: "2026-12-01T10:00:00.000Z",
            updated_at: "2026-12-01T10:00:00.000Z",
          },
        ],
      },
    ]);
    expect(statements[0]!.sql).toContain("m.state = 'active'");
    expect(statements[0]!.sql).toContain("as orphaned");
  });

  it("lists instance-wide accounts for a panel admin with non-member role null", async () => {
    const { db, statements } = fakeDb({ accounts: [accountRow({ role: null, orphaned: true })] });
    const accounts = await listAccountsForPanel({ db }, ADMIN, { includeAll: true });
    expect(accounts[0]).toMatchObject({ role: null, is_member: false, orphaned: true });
    expect(statements[0]!.sql).toContain("left join module_finances.members");
  });

  it("creates an account with the caller as owner and audits the membership", async () => {
    const { db, statements } = fakeDb({ banks: [] });
    const account = await createAccount(
      { db, now: () => NOW },
      { userId: USER, role: "user" },
      { name: "  Casa  ", base_currency: "eur" },
    );
    expect(account).toMatchObject({
      id: ACCOUNT,
      name: "Casa",
      base_currency: "EUR",
      role: "owner",
      is_member: true,
      orphaned: false,
      bank_accounts: [],
    });
    expect(statements.some((entry) => entry.sql.includes("insert into module_finances.accounts"))).toBe(true);
    expect(statements.some((entry) => entry.sql.includes("insert into module_finances.members"))).toBe(true);
    expect(statements.some((entry) => entry.sql.includes("insert into module_finances.member_events"))).toBe(true);
  });

  it("rejects a currency that is not enabled in the instance", async () => {
    const { db, statements } = fakeDb({ currencyEnabled: false });
    const error = await domainError(() =>
      createAccount({ db }, { userId: USER, role: "user" }, { name: "Casa", base_currency: "USD" }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "currency_not_enabled" });
    expect(statements.some((entry) => /^(insert|update|delete)/i.test(entry.sql.trim()))).toBe(false);
  });

  it("keeps the caller as owner when owner_email is empty or matches the caller", async () => {
    const empty = fakeDb({ banks: [] });
    const emptyAccount = await createAccount(
      { db: empty.db, now: () => NOW },
      { userId: USER, role: "user" },
      { name: "Casa", base_currency: "EUR", owner_email: "  " },
    );
    expect(emptyAccount).toMatchObject({ role: "owner", is_member: true, orphaned: false });
    expect(empty.statements.some((entry) => entry.sql.includes("from auth.users"))).toBe(false);

    const own = fakeDb({ banks: [], resolvedUserId: USER });
    const ownAccount = await createAccount(
      { db: own.db, now: () => NOW },
      { userId: USER, role: "user" },
      { name: "Casa", base_currency: "EUR", owner_email: "USER@Example.com" },
    );
    expect(ownAccount).toMatchObject({ role: "owner", is_member: true, orphaned: false });
    const memberInsert = own.statements.find((entry) =>
      entry.sql.includes("insert into module_finances.members"),
    );
    expect(memberInsert?.params).toEqual([ACCOUNT, USER, NOW.toISOString()]);
  });

  it("lets an admin or super_admin create an account for another existing user as its owner", async () => {
    for (const role of ["admin", "super_admin"] as const) {
      const { db, statements } = fakeDb({ banks: [], resolvedUserId: OTHER });
      const account = await createAccount(
        { db, now: () => NOW },
        { userId: ADMIN, role },
        { name: "Casa de Ana", base_currency: "EUR", owner_email: "Ana@Example.com" },
      );
      expect(account).toMatchObject({
        name: "Casa de Ana",
        base_currency: "EUR",
        role: null,
        is_member: false,
        orphaned: false,
        created_by: ADMIN,
      });
      const accountInsert = statements.find((entry) =>
        entry.sql.includes("insert into module_finances.accounts"),
      );
      expect(accountInsert?.params).toEqual(["Casa de Ana", "EUR", ADMIN, NOW.toISOString()]);
      const memberInsert = statements.find((entry) =>
        entry.sql.includes("insert into module_finances.members"),
      );
      expect(memberInsert?.sql).toContain("'owner'");
      expect(memberInsert?.params).toEqual([ACCOUNT, OTHER, NOW.toISOString()]);
      expect(
        statements.filter((entry) => entry.sql.includes("insert into module_finances.members")),
      ).toHaveLength(1);
      const event = statements.find((entry) =>
        entry.sql.includes("insert into module_finances.member_events"),
      );
      expect(event?.params).toEqual([
        ACCOUNT,
        "55555555-5555-4555-8555-555555555555",
        ADMIN,
        JSON.stringify({ role_after: "owner" }),
        NOW.toISOString(),
      ]);
    }
  });

  it("rejects a non-admin naming another owner and never creates rows", async () => {
    const other = fakeDb({ banks: [], resolvedUserId: OTHER });
    const forbidden = await domainError(() =>
      createAccount(
        { db: other.db },
        { userId: USER, role: "user" },
        { name: "Casa", base_currency: "EUR", owner_email: "ana@example.com" },
      ),
    );
    expect(forbidden.code).toBe("forbidden");
    expect(other.statements.some((entry) => /^(insert|update|delete)/i.test(entry.sql.trim()))).toBe(false);

    const missing = fakeDb({ banks: [], userFound: false });
    const hidden = await domainError(() =>
      createAccount(
        { db: missing.db },
        { userId: USER, role: "user" },
        { name: "Casa", base_currency: "EUR", owner_email: "nobody@example.com" },
      ),
    );
    expect(hidden.code).toBe("forbidden");
    expect(missing.statements.some((entry) => /^(insert|update|delete)/i.test(entry.sql.trim()))).toBe(false);

    const delegated = fakeDb({ banks: [], resolvedUserId: OTHER });
    const delegatedError = await domainError(() =>
      createAccount(
        { db: delegated.db },
        { userId: USER, role: "" },
        { name: "Casa", base_currency: "EUR", owner_email: "ana@example.com" },
      ),
    );
    expect(delegatedError.code).toBe("forbidden");
  });

  it("fails clearly for an admin when the owner email has no active account", async () => {
    const missing = fakeDb({ banks: [], userFound: false });
    const error = await domainError(() =>
      createAccount(
        { db: missing.db },
        { userId: ADMIN, role: "admin" },
        { name: "Casa", base_currency: "EUR", owner_email: "nobody@example.com" },
      ),
    );
    expect(error.code).toBe("not_found");
    expect(error.message).toBe("No user with that email. Invite them from Invitations first.");
    expect(error.details).toMatchObject({ reason: "owner_not_found" });
    expect(missing.statements.some((entry) => /^(insert|update|delete)/i.test(entry.sql.trim()))).toBe(false);
  });

  it("rejects a malformed owner email before creating anything", async () => {
    const { db, statements } = fakeDb({ banks: [] });
    const error = await domainError(() =>
      createAccount(
        { db },
        { userId: ADMIN, role: "admin" },
        { name: "Casa", base_currency: "EUR", owner_email: "not-an-email" },
      ),
    );
    expect(error.code).toBe("validation_failed");
    expect(statements.some((entry) => /^(insert|update|delete)/i.test(entry.sql.trim()))).toBe(false);
  });

  it("replays an idempotent account creation without duplicating rows or mixing payloads", async () => {
    const store = memoryIdempotency();
    const { db, statements } = fakeDb({ banks: [], resolvedUserId: OTHER });
    const deps = { db, now: () => NOW, idempotencyStore: store };
    const actor = { userId: ADMIN, role: "admin" };
    const input = { name: "Casa", base_currency: "EUR", owner_email: "ana@example.com" };
    const first = await createAccount(deps, actor, input, { idempotencyKey: "key-1" });
    const replay = await createAccount(deps, actor, input, { idempotencyKey: "key-1" });
    expect(replay).toEqual(first);
    const inserts = (needle: string) =>
      statements.filter((entry) => entry.sql.includes(needle)).length;
    expect(inserts("insert into module_finances.accounts")).toBe(1);
    expect(inserts("insert into module_finances.members")).toBe(1);
    expect(inserts("insert into module_finances.member_events")).toBe(1);

    const mismatch = await domainError(() =>
      createAccount(
        deps,
        actor,
        { ...input, owner_email: "other@example.com" },
        { idempotencyKey: "key-1" },
      ),
    );
    expect(mismatch.code).toBe("conflict");
    expect(mismatch.details).toMatchObject({ idempotency: "payload_mismatch" });
    expect(inserts("insert into module_finances.accounts")).toBe(1);
  });

  it("adds a bank account for an owner or member and rejects viewers and currency mismatch", async () => {
    const ok = fakeDb({ membershipRole: "member", banks: [bankRow()] });
    const created = await addBankAccount({ db: ok.db }, USER, ACCOUNT, {
      name: "Cuenta nómina",
      kind: "checking",
      iban_last4: "1234",
    });
    expect(created).toMatchObject({ id: BANK, name: "Cuenta nómina", currency: "EUR" });
    expect(ok.statements.some((entry) => entry.sql.includes("insert into module_finances.bank_accounts"))).toBe(true);

    const viewer = fakeDb({ membershipRole: "viewer" });
    expect(
      (await domainError(() =>
        addBankAccount({ db: viewer.db }, USER, ACCOUNT, { name: "X", kind: "cash" }),
      )).code,
    ).toBe("forbidden");

    const mismatch = fakeDb({ membershipRole: "owner" });
    const error = await domainError(() =>
      addBankAccount({ db: mismatch.db }, USER, ACCOUNT, {
        name: "USD",
        kind: "checking",
        currency: "USD",
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "currency_mismatch" });

    const duplicate = fakeDb({ membershipRole: "owner", duplicateBank: true });
    const duplicateError = await domainError(() =>
      addBankAccount({ db: duplicate.db }, USER, ACCOUNT, { name: "Cuenta nómina", kind: "checking" }),
    );
    expect(duplicateError.code).toBe("conflict");
    expect(duplicateError.details).toMatchObject({ reason: "duplicate_bank_account" });
  });

  it("archives an account for an owner only and keeps it in the list", async () => {
    const owner = fakeDb({
      membershipRole: "owner",
      accounts: [accountRow({ archived_at: "2026-12-15T10:00:00.000Z" })],
    });
    const archived = await archiveAccount({ db: owner.db, now: () => NOW }, USER, ACCOUNT);
    expect(archived.archived_at).toBe("2026-12-15T10:00:00.000Z");
    expect(owner.statements.some((entry) => entry.sql.includes("update module_finances.accounts"))).toBe(true);

    const member = fakeDb({ membershipRole: "member" });
    expect(
      (await domainError(() => archiveAccount({ db: member.db }, USER, ACCOUNT))).code,
    ).toBe("forbidden");
  });

  it("lets a super_admin assign an owner to an orphaned account and audits it", async () => {
    const forbidden = fakeDb({ owners: 0, userFound: true });
    expect(
      (await domainError(() =>
        assignOwner({ db: forbidden.db }, { userId: USER, role: "admin" }, ACCOUNT, { email: "a@b.c" }),
      )).code,
    ).toBe("forbidden");

    const assigned = fakeDb({ owners: 0, userFound: true, existingMember: null });
    const result = await assignOwner(
      { db: assigned.db, now: () => NOW },
      { userId: ADMIN, role: "super_admin" },
      ACCOUNT,
      { email: "Ana@Example.com" },
    );
    expect(result).toEqual({ message: "The account now has an owner." });
    expect(
      assigned.statements.some(
        (entry) =>
          entry.sql.includes("insert into module_finances.member_events") &&
          entry.sql.includes("'owner_assigned'"),
      ),
    ).toBe(true);

    const notOrphaned = fakeDb({ owners: 1, userFound: true });
    const conflict = await domainError(() =>
      assignOwner(
        { db: notOrphaned.db },
        { userId: ADMIN, role: "super_admin" },
        ACCOUNT,
        { email: "ana@example.com" },
      ),
    );
    expect(conflict.code).toBe("conflict");
    expect(conflict.details).toMatchObject({ reason: "not_orphaned" });
  });

  it("lists bank accounts only for active members", async () => {
    const member = fakeDb({ membershipRole: "viewer", banks: [bankRow()] });
    await expect(listBankAccounts({ db: member.db }, USER, ACCOUNT)).resolves.toHaveLength(1);
    const outsider = fakeDb({ membershipRole: null });
    expect((await domainError(() => listBankAccounts({ db: outsider.db }, USER, ACCOUNT))).code).toBe(
      "not_found",
    );
  });

  it("turns the missing-statement reminder of a bank account on or off", async () => {
    const statements: Statement[] = [];
    const updated = bankRow({ statement_reminder_enabled: false });
    const db: QueryClient = {
      async query(sql, params = []) {
        statements.push({ sql, params });
        if (sql.includes("update module_finances.bank_accounts")) return { rows: [updated] };
        if (sql.includes("join module_finances.bank_accounts b")) {
          return {
            rows: [
              {
                id: ACCOUNT,
                archived_at: null,
                role: "owner",
                bank_archived_at: null,
                bank_account_id: BANK,
              },
            ],
          };
        }
        throw new Error(`unexpected query: ${sql}`);
      },
    };
    const result = await setBankAccountReminder(
      { db, now: () => NOW },
      USER,
      ACCOUNT,
      BANK,
      false,
    );
    expect(result.statement_reminder_enabled).toBe(false);
    expect(result.id).toBe(BANK);
    const update = statements.find((entry) => entry.sql.includes("update module_finances.bank_accounts"));
    expect(update?.params).toEqual([BANK, ACCOUNT, false, NOW.toISOString()]);
  });

  it("refuses reminder edits to viewers, archived resources and missing bank accounts", async () => {
    function accessDb(row: Record<string, unknown> | null): QueryClient {
      return {
        async query(sql) {
          if (sql.includes("join module_finances.bank_accounts b")) {
            return { rows: row ? [row] : [] };
          }
          throw new Error(`unexpected query: ${sql}`);
        },
      };
    }
    const base = {
      id: ACCOUNT,
      archived_at: null,
      role: "member",
      bank_archived_at: null,
      bank_account_id: BANK,
    };
    await expect(
      domainError(() =>
        setBankAccountReminder({ db: accessDb({ ...base, role: "viewer" }) }, USER, ACCOUNT, BANK, true),
      ),
    ).resolves.toMatchObject({ code: "forbidden" });
    const archivedAccount = await domainError(() =>
      setBankAccountReminder(
        { db: accessDb({ ...base, archived_at: "2026-12-02T10:00:00.000Z" }) },
        USER,
        ACCOUNT,
        BANK,
        true,
      ),
    );
    expect(archivedAccount.details).toMatchObject({ reason: "account_archived" });
    const archivedBank = await domainError(() =>
      setBankAccountReminder(
        { db: accessDb({ ...base, bank_archived_at: "2026-12-02T10:00:00.000Z" }) },
        USER,
        ACCOUNT,
        BANK,
        true,
      ),
    );
    expect(archivedBank.details).toMatchObject({ reason: "bank_account_archived" });
    await expect(
      domainError(() => setBankAccountReminder({ db: accessDb(null) }, USER, ACCOUNT, BANK, true)),
    ).resolves.toMatchObject({ code: "not_found" });
    await expect(
      domainError(() =>
        setBankAccountReminder(
          { db: accessDb(base) },
          USER,
          ACCOUNT,
          BANK,
          "no" as unknown as boolean,
        ),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
  });
});
