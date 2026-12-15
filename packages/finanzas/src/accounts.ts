import { DomainError } from "@027apps/core/errors.js";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinanzasDeps, MemberRole } from "./members";

/**
 * Shared accounts and their bank accounts (spec §4.2, §4.6, §4.10, §10.1).
 * Every read is filtered by active membership; a panel admin may ask for the
 * instance-wide list so orphaned accounts can be found and assigned an owner.
 * Creating an account makes the caller its `owner`, archiving is owner-only and
 * keeps the account (never deletes), and a bank account always shares its
 * account's base currency in v1.
 */

export type BankAccountKind = "checking" | "savings" | "card" | "cash";
const BANK_KINDS: readonly BankAccountKind[] = ["checking", "savings", "card", "cash"];

export interface BankAccountView {
  id: string;
  account_id: string;
  name: string;
  institution: string | null;
  kind: BankAccountKind;
  currency: string;
  iban_last4: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccountView {
  id: string;
  name: string;
  base_currency: string;
  role: MemberRole | null;
  is_member: boolean;
  orphaned: boolean;
  created_by: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  bank_accounts: BankAccountView[];
}

export interface CreateAccountInput {
  name: string;
  base_currency: string;
}

export interface AddBankAccountInput {
  name: string;
  institution?: string | null;
  kind: BankAccountKind;
  currency?: string | null;
  iban_last4?: string | null;
}

export interface AssignOwnerInput {
  email: string;
}

export interface AccountWriteDeps extends FinanzasDeps {
  idempotencyStore?: IdempotencyStore;
}

export interface WriteOptions {
  idempotencyKey?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY = /^[A-Z]{3}$/;
const IBAN_LAST4 = /^[A-Za-z0-9]{4}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function nowOf(deps: FinanzasDeps): Date {
  return deps.now?.() ?? new Date();
}

function run<T>(deps: FinanzasDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

async function idempotent<T>(
  deps: AccountWriteDeps,
  actorId: string,
  endpoint: string,
  options: WriteOptions,
  payload: unknown,
  write: () => Promise<T>,
): Promise<T> {
  const key = parseIdempotencyKey(options.idempotencyKey);
  if (!key) return write();
  const store = deps.idempotencyStore ?? createPostgresIdempotencyStore(deps.db);
  return withIdempotency(
    store,
    { callerKind: "delegated", callerId: actorId, endpoint, key },
    payload,
    write,
  );
}

function toBankAccountView(row: Record<string, unknown>): BankAccountView {
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    name: String(row.name),
    institution: nullableString(row.institution),
    kind: String(row.kind ?? "checking") as BankAccountKind,
    currency: String(row.currency).trim(),
    iban_last4: nullableString(row.iban_last4),
    archived_at: toIso(row.archived_at),
    created_at: toIso(row.created_at) ?? new Date(0).toISOString(),
    updated_at: toIso(row.updated_at) ?? new Date(0).toISOString(),
  };
}

function toAccountView(
  row: Record<string, unknown>,
  banks: BankAccountView[],
): AccountView {
  const role = row.role === null || row.role === undefined ? null : (String(row.role) as MemberRole);
  const orphaned =
    row.orphaned === true || row.orphaned === "true" || row.orphaned === "t";
  return {
    id: String(row.id),
    name: String(row.name),
    base_currency: String(row.base_currency).trim(),
    role,
    is_member: role !== null,
    orphaned,
    created_by: nullableString(row.created_by),
    archived_at: toIso(row.archived_at),
    created_at: toIso(row.created_at) ?? new Date(0).toISOString(),
    updated_at: toIso(row.updated_at) ?? new Date(0).toISOString(),
    bank_accounts: banks.filter((bank) => bank.account_id === String(row.id)),
  };
}

const ACCOUNT_COLUMNS = `
  a.id, a.name, a.base_currency, a.created_by, a.archived_at, a.created_at, a.updated_at,
  m.role,
  not exists (
    select 1
      from module_finanzas.members o
     where o.account_id = a.id
       and o.role = 'owner'
       and o.state = 'active'
       and o.user_id is not null
  ) as orphaned
`;

const BANK_SELECT = `
  select id, account_id, name, institution, kind, currency, iban_last4,
         archived_at, created_at, updated_at
    from module_finanzas.bank_accounts
`;

async function bankAccountsFor(
  db: QueryClient,
  accountIds: readonly string[],
): Promise<BankAccountView[]> {
  if (accountIds.length === 0) return [];
  const { rows } = await db.query(
    `${BANK_SELECT}
      where account_id = any($1::uuid[])
      order by archived_at nulls first, name asc, id asc`,
    [accountIds],
  );
  return rows.map(toBankAccountView);
}


/** Bank accounts of an account the caller belongs to (any active role). */
export async function listBankAccounts(
  deps: FinanzasDeps,
  userId: string,
  rawAccountId: string,
): Promise<BankAccountView[]> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const { rows } = await deps.db.query(
    `select 1 from module_finanzas.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, normalizedUser],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return bankAccountsFor(deps.db, [accountId]);
}

/**
 * Accounts the caller can see. With `includeAll` (panel admin) every account
 * is returned, with `role = null` when the caller is not an active member, so
 * orphaned accounts can be found for owner assignment.
 */
export async function listAccountsForPanel(
  deps: FinanzasDeps,
  userId: string,
  options: { includeAll?: boolean } = {},
): Promise<AccountView[]> {
  const normalizedUser = requireId(userId, "user id");
  const { rows } = options.includeAll
    ? await deps.db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finanzas.accounts a
           left join module_finanzas.members m
             on m.account_id = a.id
            and m.user_id = $1
            and m.state = 'active'
          order by a.archived_at nulls first, a.name asc, a.id asc`,
        [normalizedUser],
      )
    : await deps.db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finanzas.accounts a
           join module_finanzas.members m
             on m.account_id = a.id
            and m.user_id = $1
            and m.state = 'active'
          order by a.archived_at nulls first, a.name asc, a.id asc`,
        [normalizedUser],
      );
  const banks = await bankAccountsFor(
    deps.db,
    rows.map((row) => String(row.id)),
  );
  return rows.map((row) => toAccountView(row, banks));
}

async function loadAccount(
  db: QueryClient,
  userId: string,
  accountId: string,
  options: { includeAll?: boolean } = {},
): Promise<AccountView | null> {
  const { rows } = options.includeAll
    ? await db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finanzas.accounts a
           left join module_finanzas.members m
             on m.account_id = a.id
            and m.user_id = $2
            and m.state = 'active'
          where a.id = $1`,
        [accountId, userId],
      )
    : await db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finanzas.accounts a
           join module_finanzas.members m
             on m.account_id = a.id
            and m.user_id = $2
            and m.state = 'active'
          where a.id = $1`,
        [accountId, userId],
      );
  if (!rows[0]) return null;
  const banks = await bankAccountsFor(db, [accountId]);
  return toAccountView(rows[0], banks);
}

async function assertCurrencyEnabled(db: QueryClient, currency: string): Promise<void> {
  const { rows } = await db.query(
    "select enabled from public.currencies where code = $1 limit 1",
    [currency],
  );
  if (!rows[0] || rows[0].enabled !== true) {
    throw new DomainError("validation_failed", "The currency is not enabled", {
      reason: "currency_not_enabled",
    });
  }
}

/** Creates a shared account and makes the caller its effective owner. */
export async function createAccount(
  deps: AccountWriteDeps,
  actorId: string,
  input: CreateAccountInput,
  options: WriteOptions = {},
): Promise<AccountView> {
  const normalizedActor = requireId(actorId, "user id");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 80) {
    throw new DomainError("validation_failed", "name must be 1..80 characters");
  }
  const currency = typeof input.base_currency === "string" ? input.base_currency.trim().toUpperCase() : "";
  if (!CURRENCY.test(currency)) {
    throw new DomainError("validation_failed", "base_currency must be an ISO 4217 code");
  }
  return idempotent(deps, normalizedActor, "finances/accounts", options, { ...input, base_currency: currency }, () => run(deps, async (db) => {
    await assertCurrencyEnabled(db, currency);
    const now = nowOf(deps).toISOString();
    const { rows: accounts } = await db.query(
      `insert into module_finanzas.accounts
         (name, base_currency, created_by, created_at, updated_at)
       values ($1, $2, $3, $4, $4)
       returning id, name, base_currency, created_by, archived_at, created_at, updated_at`,
      [name, currency, normalizedActor, now],
    );
    const account = accounts[0]!;
    const { rows: members } = await db.query(
      `insert into module_finanzas.members
         (account_id, user_id, role, state, joined_at, created_at, updated_at)
       values ($1, $2, 'owner', 'active', $3, $3, $3)
       returning id`,
      [String(account.id), normalizedActor, now],
    );
    await db.query(
      `insert into module_finanzas.member_events
         (account_id, member_id, action, actor_id, detail, created_at)
       values ($1, $2, 'added', $3, $4::jsonb, $5)`,
      [
        String(account.id),
        String(members[0]?.id),
        normalizedActor,
        JSON.stringify({ role_after: "owner" }),
        now,
      ],
    );
    return toAccountView({ ...account, role: "owner", orphaned: false }, []);
  }));
}

/** Adds a bank account to an active shared account (owner or member). */
export async function addBankAccount(
  deps: AccountWriteDeps,
  actorId: string,
  rawAccountId: string,
  input: AddBankAccountInput,
  options: WriteOptions = {},
): Promise<BankAccountView> {
  const normalizedActor = requireId(actorId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 80) {
    throw new DomainError("validation_failed", "name must be 1..80 characters");
  }
  const institution =
    typeof input.institution === "string" && input.institution.trim() !== ""
      ? input.institution.trim()
      : null;
  if (institution !== null && institution.length > 80) {
    throw new DomainError("validation_failed", "institution must be at most 80 characters");
  }
  if (!BANK_KINDS.includes(input.kind)) {
    throw new DomainError("validation_failed", "invalid bank account kind");
  }
  let ibanLast4: string | null = null;
  if (typeof input.iban_last4 === "string" && input.iban_last4.trim() !== "") {
    ibanLast4 = input.iban_last4.trim();
    if (!IBAN_LAST4.test(ibanLast4)) {
      throw new DomainError("validation_failed", "iban_last4 must be 4 letters or digits");
    }
  }
  return idempotent(deps, normalizedActor, `finances/accounts/${accountId}/bank-accounts`, options, { account_id: accountId, ...input }, () => run(deps, async (db) => {
    const { rows } = await db.query(
      `select a.id, a.base_currency, a.archived_at, m.role
         from module_finanzas.accounts a
         join module_finanzas.members m
           on m.account_id = a.id
          and m.user_id = $2
          and m.state = 'active'
        where a.id = $1`,
      [accountId, normalizedActor],
    );
    const account = rows[0];
    if (!account) throw new DomainError("not_found");
    if (account.archived_at !== null && account.archived_at !== undefined) {
      throw new DomainError("conflict", "The account is archived", { reason: "account_archived" });
    }
    if (String(account.role) === "viewer") throw new DomainError("forbidden");
    const baseCurrency = String(account.base_currency).trim();
    const currency =
      typeof input.currency === "string" && input.currency.trim() !== ""
        ? input.currency.trim().toUpperCase()
        : baseCurrency;
    if (currency !== baseCurrency) {
      throw new DomainError("validation_failed", "The bank account currency must match the account", {
        reason: "currency_mismatch",
        expected_currency: baseCurrency,
      });
    }
    const now = nowOf(deps).toISOString();
    let rowsOut: Record<string, unknown>[];
    try {
      const inserted = await db.query(
        `insert into module_finanzas.bank_accounts
           (account_id, name, institution, kind, currency, iban_last4, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $7)
         returning id, account_id, name, institution, kind, currency, iban_last4,
                   archived_at, created_at, updated_at`,
        [accountId, name, institution, input.kind, currency, ibanLast4, now],
      );
      rowsOut = inserted.rows;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: unknown }).code === "23505"
      ) {
        throw new DomainError("conflict", "A bank account with that name already exists", {
          reason: "duplicate_bank_account",
        });
      }
      throw error;
    }
    return toBankAccountView(rowsOut[0]!);
  }));
}

/** Archives a shared account (owner only). Archiving never deletes data. */
export async function archiveAccount(
  deps: AccountWriteDeps,
  actorId: string,
  rawAccountId: string,
  options: WriteOptions = {},
): Promise<AccountView> {
  const normalizedActor = requireId(actorId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  return idempotent(deps, normalizedActor, `finances/accounts/${accountId}/archive`, options, { account_id: accountId, archive: true }, () => run(deps, async (db) => {
    const { rows } = await db.query(
      `select a.id, a.archived_at, m.role
         from module_finanzas.accounts a
         join module_finanzas.members m
           on m.account_id = a.id
          and m.user_id = $2
          and m.state = 'active'
        where a.id = $1
        for update of a`,
      [accountId, normalizedActor],
    );
    const account = rows[0];
    if (!account) throw new DomainError("not_found");
    if (String(account.role) !== "owner") throw new DomainError("forbidden");
    if (account.archived_at === null || account.archived_at === undefined) {
      const now = nowOf(deps).toISOString();
      await db.query(
        `update module_finanzas.accounts
            set archived_at = $2, updated_at = $2
          where id = $1`,
        [accountId, now],
      );
    }
    const view = await loadAccount(db, normalizedActor, accountId);
    if (!view) throw new DomainError("not_found");
    return view;
  }));
}

/**
 * A `super_admin` assigns an owner to an orphaned account (no effective owner
 * left after a profile was purged). Audited as `owner_assigned` in
 * `member_events`; any other caller is `forbidden`.
 */
export async function assignOwner(
  deps: AccountWriteDeps,
  actor: { userId: string; role: string },
  rawAccountId: string,
  input: AssignOwnerInput,
  options: WriteOptions = {},
): Promise<{ message: string }> {
  const actorId = requireId(actor.userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  if (actor.role !== "super_admin") throw new DomainError("forbidden");
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email)) throw new DomainError("validation_failed", "invalid email");
  return idempotent(deps, actorId, `finances/accounts/${accountId}/owner`, options, { account_id: accountId, email }, () => run(deps, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtext($1))", [`finanzas:account:${accountId}`]);
    const { rows: accounts } = await db.query(
      "select id, archived_at from module_finanzas.accounts where id = $1",
      [accountId],
    );
    if (!accounts[0]) throw new DomainError("not_found");
    if (accounts[0].archived_at !== null && accounts[0].archived_at !== undefined) {
      throw new DomainError("conflict", "The account is archived", { reason: "account_archived" });
    }
    const { rows: owners } = await db.query(
      `select count(*)::int as total
         from module_finanzas.members
        where account_id = $1
          and role = 'owner'
          and state = 'active'
          and user_id is not null`,
      [accountId],
    );
    if (Number(owners[0]?.total ?? 0) > 0) {
      throw new DomainError("conflict", "The account already has an owner", {
        reason: "not_orphaned",
      });
    }
    const { rows: users } = await db.query(
      `select u.id
         from auth.users u
         join public.profiles p on p.id = u.id
        where lower(u.email) = lower($1)
          and p.deactivated_at is null
        limit 1`,
      [email],
    );
    const targetUserId = users[0]?.id === undefined ? null : String(users[0].id);
    if (!targetUserId) throw new DomainError("not_found", "No registered account matches that email");
    const { rows: existing } = await db.query(
      `select id, role, state
         from module_finanzas.members
        where account_id = $1 and user_id = $2`,
      [accountId, targetUserId],
    );
    const now = nowOf(deps).toISOString();
    let memberId: string;
    let detail: Record<string, string> | null = { role_after: "owner" };
    if (existing[0]) {
      memberId = String(existing[0].id);
      detail =
        existing[0].role === null || existing[0].role === undefined
          ? detail
          : { role_before: String(existing[0].role), role_after: "owner" };
      await db.query(
        `update module_finanzas.members
            set role = 'owner', state = 'active', joined_at = coalesce(joined_at, $3),
                left_at = null, updated_at = $3
          where id = $1 and account_id = $2`,
        [memberId, accountId, now],
      );
    } else {
      const { rows: created } = await db.query(
        `insert into module_finanzas.members
           (account_id, user_id, role, state, joined_at, created_at, updated_at)
         values ($1, $2, 'owner', 'active', $3, $3, $3)
         returning id`,
        [accountId, targetUserId, now],
      );
      memberId = String(created[0]!.id);
    }
    await db.query(
      `insert into module_finanzas.member_events
         (account_id, member_id, action, actor_id, detail, created_at)
       values ($1, $2, 'owner_assigned', $3, $4::jsonb, $5)`,
      [accountId, memberId, actorId, detail ? JSON.stringify(detail) : null, now],
    );
    return { message: "The account now has an owner." };
  }));
}


/**
 * Shared accounts visible to a caller (spec §11.2, task 14). Reads are filtered
 * through active membership and never select the bank profile, the opening
 * balance or any IBAN data: the MCP summary lists only what an assistant needs
 * to choose an account and a bank account.
 */

export interface BankAccountSummary {
  id: string;
  name: string;
  institution: string | null;
  kind: string;
  currency: string;
}

export interface SharedAccountSummary {
  id: string;
  name: string;
  base_currency: string;
  role: MemberRole;
  bank_accounts: BankAccountSummary[];
}

function requireSummaryUserId(value: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", "invalid user id");
  return value;
}

/** The caller's non-archived shared accounts and their non-archived bank accounts. */
export async function listAccounts(
  deps: FinanzasDeps,
  userId: string,
): Promise<SharedAccountSummary[]> {
  const normalizedUser = requireSummaryUserId(userId);
  const { rows: accountRows } = await deps.db.query(
    `select a.id, a.name, a.base_currency, m.role
       from module_finanzas.accounts a
       join module_finanzas.members m
         on m.account_id = a.id
        and m.user_id = $1
        and m.state = 'active'
      where a.archived_at is null
      order by a.name asc, a.id asc`,
    [normalizedUser],
  );
  if (accountRows.length === 0) return [];
  const accountIds = accountRows.map((row) => String(row.id));
  const { rows: bankRows } = await deps.db.query(
    `select id, account_id, name, institution, kind, currency
       from module_finanzas.bank_accounts
      where account_id = any($1::uuid[]) and archived_at is null
      order by name asc, id asc`,
    [accountIds],
  );
  const banksByAccount = new Map<string, BankAccountSummary[]>();
  for (const row of bankRows) {
    const accountId = String(row.account_id);
    const list = banksByAccount.get(accountId) ?? [];
    list.push({
      id: String(row.id),
      name: String(row.name),
      institution: nullableString(row.institution),
      kind: String(row.kind ?? "checking"),
      currency: String(row.currency).trim(),
    });
    banksByAccount.set(accountId, list);
  }
  return accountRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    base_currency: String(row.base_currency).trim(),
    role: String(row.role) as MemberRole,
    bank_accounts: banksByAccount.get(String(row.id)) ?? [],
  }));
}
