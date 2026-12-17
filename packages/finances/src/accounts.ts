import { DomainError } from "@027apps/core/errors.js";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { findActiveUserIdByEmail, type FinancesDeps, type MemberRole } from "./members";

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
  /** Whether the missing-statement reminder may notify for this bank account. */
  statement_reminder_enabled: boolean;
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
  /**
   * Optional owner email. Empty/omitted (or the caller's own email) makes the
   * caller the owner; a different email is only accepted from a panel admin
   * (`admin`/`super_admin`) and must match an active user.
   */
  owner_email?: string | null;
}

export interface CreateAccountActor {
  userId: string;
  role: string;
}

export interface ResetAccountDataInput {
  /** Must exactly match the group's current name (after trimming). */
  confirmName: string;
}

export interface ResetAccountDataResult {
  account_id: string;
  deleted: {
    movements: number;
    imports: number;
    /**
     * Recurring series overrides deleted with the movements they were derived
     * from (1.10.0). They are not kept across a reset.
     */
    recurring_overrides: number;
  };
}

/**
 * Clears everything imported into a shared account (owner only): movements,
 * import history, movement decisions and recurring series overrides go in one
 * transaction. The group, its members, bank accounts (including their import
 * profile and per-bank statement reminder switch), envelopes, rules, learned
 * concepts, settings and Core audit rows stay untouched. The statement
 * reminder dedupe log also stays: clearing data never re-sends a reminder
 * already delivered for a month, and with no import history no reminder can
 * fire until a statement is imported again. Recurring overrides are derived
 * decisions on movements that are wiped, so they are cleared too instead of
 * leaking into future history.
 * The caller must type the exact current group name; a mismatch fails with
 * `validation_failed` and `details.reason = "confirmation_mismatch"`.
 */
export async function resetAccountData(
  deps: AccountWriteDeps,
  actorId: string,
  rawAccountId: string,
  input: ResetAccountDataInput,
  options: WriteOptions = {},
): Promise<ResetAccountDataResult> {
  const normalizedActor = requireId(actorId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const confirmed = typeof input.confirmName === "string" ? input.confirmName.trim() : "";
  return idempotent(
    deps,
    normalizedActor,
    `finances/accounts/${accountId}/reset`,
    options,
    { account_id: accountId, confirm_name: confirmed },
    () =>
      run(deps, async (db) => {
        const { rows } = await db.query(
          `select a.id, a.name, a.archived_at, m.role
             from module_finances.accounts a
             join module_finances.members m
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
        if (account.archived_at !== null && account.archived_at !== undefined) {
          throw new DomainError("conflict", "The account is archived", {
            reason: "account_archived",
          });
        }
        if (confirmed === "" || confirmed !== String(account.name).trim()) {
          throw new DomainError("validation_failed", "Type the group name to confirm", {
            reason: "confirmation_mismatch",
          });
        }
        // Decisions can reference a movement through their own account_id or
        // follow the movement; delete them before the movements they audit.
        await db.query(
          `delete from module_finances.movement_decisions
            where account_id = $1
               or movement_id in (select id from module_finances.movements where account_id = $1)
            returning id`,
          [accountId],
        );
        const movements = await db.query(
          "delete from module_finances.movements where account_id = $1 returning id",
          [accountId],
        );
        const imports = await db.query(
          "delete from module_finances.imports where account_id = $1 returning id",
          [accountId],
        );
        const recurringOverrides = await db.query(
          "delete from module_finances.recurring_series_overrides where account_id = $1 returning series_key",
          [accountId],
        );
        // rules.learned_from is jsonb traceability without an FK: rules stay
        // untouched, while rules.hits/last_hit_at remain as historical counters.
        return {
          account_id: accountId,
          deleted: {
            movements: movements.rows.length,
            imports: imports.rows.length,
            recurring_overrides: recurringOverrides.rows.length,
          },
        };
      }),
  );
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

export interface AccountWriteDeps extends FinancesDeps {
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

function nowOf(deps: FinancesDeps): Date {
  return deps.now?.() ?? new Date();
}

function run<T>(deps: FinancesDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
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

function boolDefaultTrue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return value === true || value === "t" || value === "true" || value === 1;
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
    statement_reminder_enabled: boolDefaultTrue(row.statement_reminder_enabled),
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
      from module_finances.members o
     where o.account_id = a.id
       and o.role = 'owner'
       and o.state = 'active'
       and o.user_id is not null
  ) as orphaned
`;

const BANK_SELECT = `
  select id, account_id, name, institution, kind, currency, iban_last4,
         statement_reminder_enabled, archived_at, created_at, updated_at
    from module_finances.bank_accounts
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
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
): Promise<BankAccountView[]> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const { rows } = await deps.db.query(
    `select 1 from module_finances.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, normalizedUser],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return bankAccountsFor(deps.db, [accountId]);
}

/**
 * Accounts the caller can see. By default only active memberships are
 * returned, which is the public API contract for every client. With
 * `includeAll` (panel server loaders only, never the public route) every
 * account is returned, with `role = null` when the caller is not an active
 * member, so orphaned accounts can be found for owner assignment.
 */
export async function listAccountsForPanel(
  deps: FinancesDeps,
  userId: string,
  options: { includeAll?: boolean } = {},
): Promise<AccountView[]> {
  const normalizedUser = requireId(userId, "user id");
  const { rows } = options.includeAll
    ? await deps.db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finances.accounts a
           left join module_finances.members m
             on m.account_id = a.id
            and m.user_id = $1
            and m.state = 'active'
          order by a.archived_at nulls first, a.name asc, a.id asc`,
        [normalizedUser],
      )
    : await deps.db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finances.accounts a
           join module_finances.members m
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
           from module_finances.accounts a
           left join module_finances.members m
             on m.account_id = a.id
            and m.user_id = $2
            and m.state = 'active'
          where a.id = $1`,
        [accountId, userId],
      )
    : await db.query(
        `select ${ACCOUNT_COLUMNS}
           from module_finances.accounts a
           join module_finances.members m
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

/**
 * Creates a shared account and makes the caller its effective owner. A panel
 * `admin`/`super_admin` may instead name another existing active user with
 * `owner_email`: the target becomes the owner, the actor is not a member and
 * `created_by` keeps the actor for traceability.
 */
export async function createAccount(
  deps: AccountWriteDeps,
  actor: CreateAccountActor,
  input: CreateAccountInput,
  options: WriteOptions = {},
): Promise<AccountView> {
  const normalizedActor = requireId(actor.userId, "user id");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 80) {
    throw new DomainError("validation_failed", "name must be 1..80 characters");
  }
  const currency = typeof input.base_currency === "string" ? input.base_currency.trim().toUpperCase() : "";
  if (!CURRENCY.test(currency)) {
    throw new DomainError("validation_failed", "base_currency must be an ISO 4217 code");
  }
  if (
    input.owner_email !== undefined &&
    input.owner_email !== null &&
    typeof input.owner_email !== "string"
  ) {
    throw new DomainError("validation_failed", "invalid email");
  }
  const ownerEmail =
    typeof input.owner_email === "string" ? input.owner_email.trim().toLowerCase() : "";
  if (ownerEmail !== "" && !EMAIL.test(ownerEmail)) {
    throw new DomainError("validation_failed", "invalid email");
  }
  const canAssignOtherOwner = actor.role === "admin" || actor.role === "super_admin";
  const payload = { name, base_currency: currency, owner_email: ownerEmail };
  return idempotent(deps, normalizedActor, "finances/accounts", options, payload, () => run(deps, async (db) => {
    await assertCurrencyEnabled(db, currency);
    let ownerUserId = normalizedActor;
    if (ownerEmail !== "") {
      const targetUserId = await findActiveUserIdByEmail(db, ownerEmail);
      if (!canAssignOtherOwner) {
        if (targetUserId !== normalizedActor) throw new DomainError("forbidden");
      } else if (targetUserId === null) {
        throw new DomainError(
          "not_found",
          "No user with that email. Invite them from Invitations first.",
          { reason: "owner_not_found" },
        );
      } else if (targetUserId !== normalizedActor) {
        ownerUserId = targetUserId;
      }
    }
    const createsForOther = ownerUserId !== normalizedActor;
    const now = nowOf(deps).toISOString();
    const { rows: accounts } = await db.query(
      `insert into module_finances.accounts
         (name, base_currency, created_by, created_at, updated_at)
       values ($1, $2, $3, $4, $4)
       returning id, name, base_currency, created_by, archived_at, created_at, updated_at`,
      [name, currency, normalizedActor, now],
    );
    const account = accounts[0]!;
    const { rows: members } = await db.query(
      `insert into module_finances.members
         (account_id, user_id, role, state, joined_at, created_at, updated_at)
       values ($1, $2, 'owner', 'active', $3, $3, $3)
       returning id`,
      [String(account.id), ownerUserId, now],
    );
    await db.query(
      `insert into module_finances.member_events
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
    return toAccountView(
      { ...account, role: createsForOther ? null : "owner", orphaned: false },
      [],
    );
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
         from module_finances.accounts a
         join module_finances.members m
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
        `insert into module_finances.bank_accounts
           (account_id, name, institution, kind, currency, iban_last4, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $7)
         returning id, account_id, name, institution, kind, currency, iban_last4,
                   statement_reminder_enabled, archived_at, created_at, updated_at`,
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

/**
 * Turns the missing-statement push reminder of one active bank account on or
 * off (owner or member; a viewer is read-only). The group and the bank account
 * must be active; an archived one answers `conflict`. Setting the same value
 * again is a harmless idempotent update.
 */
export async function setBankAccountReminder(
  deps: AccountWriteDeps,
  actorId: string,
  rawAccountId: string,
  rawBankAccountId: string,
  enabled: boolean,
  options: WriteOptions = {},
): Promise<BankAccountView> {
  const normalizedActor = requireId(actorId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const bankAccountId = requireId(rawBankAccountId, "bank account id");
  if (typeof enabled !== "boolean") {
    throw new DomainError("validation_failed", "statement_reminder_enabled must be a boolean");
  }
  return idempotent(
    deps,
    normalizedActor,
    `finances/accounts/${accountId}/bank-accounts/${bankAccountId}/reminder`,
    options,
    { account_id: accountId, bank_account_id: bankAccountId, statement_reminder_enabled: enabled },
    () =>
      run(deps, async (db) => {
        const { rows } = await db.query(
          `select a.archived_at, a.id, m.role,
                  b.archived_at as bank_archived_at, b.id as bank_account_id
             from module_finances.accounts a
             join module_finances.members m
               on m.account_id = a.id
              and m.user_id = $2
              and m.state = 'active'
             join module_finances.bank_accounts b
               on b.account_id = a.id
              and b.id = $3
            where a.id = $1`,
          [accountId, normalizedActor, bankAccountId],
        );
        const row = rows[0];
        if (!row) throw new DomainError("not_found");
        if (String(row.role) === "viewer") throw new DomainError("forbidden");
        if (row.archived_at !== null && row.archived_at !== undefined) {
          throw new DomainError("conflict", "The account is archived", {
            reason: "account_archived",
          });
        }
        if (row.bank_archived_at !== null && row.bank_archived_at !== undefined) {
          throw new DomainError("conflict", "The bank account is archived", {
            reason: "bank_account_archived",
          });
        }
        const now = nowOf(deps).toISOString();
        const { rows: updated } = await db.query(
          `update module_finances.bank_accounts
              set statement_reminder_enabled = $3, updated_at = $4
            where id = $1 and account_id = $2
            returning id, account_id, name, institution, kind, currency, iban_last4,
                      statement_reminder_enabled, archived_at, created_at, updated_at`,
          [bankAccountId, accountId, enabled, now],
        );
        return toBankAccountView(updated[0]!);
      }),
  );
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
         from module_finances.accounts a
         join module_finances.members m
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
        `update module_finances.accounts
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
    await db.query("select pg_advisory_xact_lock(hashtext($1))", [`finances:account:${accountId}`]);
    const { rows: accounts } = await db.query(
      "select id, archived_at from module_finances.accounts where id = $1",
      [accountId],
    );
    if (!accounts[0]) throw new DomainError("not_found");
    if (accounts[0].archived_at !== null && accounts[0].archived_at !== undefined) {
      throw new DomainError("conflict", "The account is archived", { reason: "account_archived" });
    }
    const { rows: owners } = await db.query(
      `select count(*)::int as total
         from module_finances.members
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
    const targetUserId = await findActiveUserIdByEmail(db, email);
    if (!targetUserId) throw new DomainError("not_found", "No registered account matches that email");
    const { rows: existing } = await db.query(
      `select id, role, state
         from module_finances.members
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
        `update module_finances.members
            set role = 'owner', state = 'active', joined_at = coalesce(joined_at, $3),
                left_at = null, updated_at = $3
          where id = $1 and account_id = $2`,
        [memberId, accountId, now],
      );
    } else {
      const { rows: created } = await db.query(
        `insert into module_finances.members
           (account_id, user_id, role, state, joined_at, created_at, updated_at)
         values ($1, $2, 'owner', 'active', $3, $3, $3)
         returning id`,
        [accountId, targetUserId, now],
      );
      memberId = String(created[0]!.id);
    }
    await db.query(
      `insert into module_finances.member_events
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
  deps: FinancesDeps,
  userId: string,
): Promise<SharedAccountSummary[]> {
  const normalizedUser = requireSummaryUserId(userId);
  const { rows: accountRows } = await deps.db.query(
    `select a.id, a.name, a.base_currency, m.role
       from module_finances.accounts a
       join module_finances.members m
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
       from module_finances.bank_accounts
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

/**
 * PWA account and currency reads (spec §10.3): the caller's active accounts
 * with their bank accounts, opening balance and the orphaned flag, plus the
 * enabled currencies for the new-account form.
 */

export interface FinancesBankAccountView {
  id: string;
  account_id: string;
  name: string;
  institution: string | null;
  kind: BankAccountKind;
  currency: string;
  iban_last4: string | null;
  opening_balance_minor: number | null;
  statement_reminder_enabled: boolean;
}

export interface FinancesAccountView {
  id: string;
  name: string;
  base_currency: string;
  role: MemberRole;
  /** True when the account has no active owner with an account. */
  orphaned: boolean;
  bank_accounts: FinancesBankAccountView[];
}

export interface CurrencyOptions {
  default_currency: string;
  enabled: string[];
}

export interface CreateBankAccountInput {
  name: string;
  institution?: string | null;
  kind?: string | null;
  currency?: string | null;
  iban_last4?: string | null;
  opening_balance_minor?: number | null;
}

function pwaNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? null : Number(value);
}

function toFinancesBankAccountView(row: Record<string, unknown>): FinancesBankAccountView {
  const rawKind = String(row.kind ?? "checking");
  const kind = (BANK_KINDS as readonly string[]).includes(rawKind)
    ? (rawKind as BankAccountKind)
    : "checking";
  const opening = pwaNullableNumber(row.opening_balance_minor);
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    name: String(row.name),
    institution: nullableString(row.institution),
    kind,
    currency: String(row.currency).trim(),
    iban_last4: nullableString(row.iban_last4),
    opening_balance_minor: opening === null || Number.isNaN(opening) ? null : opening,
    statement_reminder_enabled: boolDefaultTrue(row.statement_reminder_enabled),
  };
}

/** Detailed accounts for the PWA: orphaned flag plus each bank account's last4 and opening balance. */
export async function listAccountsDetailed(
  deps: FinancesDeps,
  userId: string,
): Promise<FinancesAccountView[]> {
  const normalizedUser = requireId(userId, "user id");
  const { rows } = await deps.db.query(
    `select a.id, a.name, a.base_currency, m.role,
            exists (
              select 1
                from module_finances.members o
               where o.account_id = a.id
                 and o.role = 'owner'
                 and o.state = 'active'
                 and o.user_id is not null
            ) as has_owner
       from module_finances.accounts a
       join module_finances.members m
         on m.account_id = a.id
        and m.user_id = $1
        and m.state = 'active'
      where a.archived_at is null
      order by a.name asc, a.id asc`,
    [normalizedUser],
  );
  if (rows.length === 0) return [];

  const accountIds = rows.map((row) => String(row.id));
  const { rows: bankRows } = await deps.db.query(
    `select id, account_id, name, institution, kind, currency, iban_last4,
            opening_balance_minor, statement_reminder_enabled
       from module_finances.bank_accounts
      where account_id = any($1::uuid[]) and archived_at is null
      order by name asc, id asc`,
    [accountIds],
  );
  const banks = bankRows.map(toFinancesBankAccountView);
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    base_currency: String(row.base_currency).trim(),
    role: String(row.role) as MemberRole,
    orphaned: !(row.has_owner === true || row.has_owner === "t" || row.has_owner === 1),
    bank_accounts: banks.filter((bank) => bank.account_id === String(row.id)),
  }));
}

/** Enabled instance currencies and the module default, for the new-account form. */
export async function listCurrencyOptions(deps: FinancesDeps): Promise<CurrencyOptions> {
  const { rows } = await deps.db.query(
    "select code from public.currencies where enabled = true order by code asc",
  );
  const enabled = rows.map((row) => String(row.code));
  const { rows: settingRows } = await deps.db.query(
    "select value from public.settings where key = 'finances.default_currency'",
  );
  const raw = settingRows[0]?.value;
  const configured = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  const fallback = enabled.includes(configured)
    ? configured
    : enabled.includes("EUR")
      ? "EUR"
      : (enabled[0] ?? "EUR");
  return { default_currency: fallback, enabled: enabled.length > 0 ? enabled : [fallback] };
}

function pwaValidationError(message: string, reason: string): DomainError {
  return new DomainError("validation_failed", message, { reason });
}

/**
 * Adds a bank account from the PWA form. Same rules as `addBankAccount` plus
 * explicit orphaned/duplicate checks the app map to localized messages.
 */
export async function createBankAccount(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
  input: CreateBankAccountInput,
): Promise<FinancesBankAccountView> {
  const actor = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const rawName = typeof input.name === "string" ? input.name.trim() : "";
  if (rawName.length < 1 || rawName.length > 80) {
    throw pwaValidationError("invalid name", "invalid_name");
  }
  const institution =
    typeof input.institution === "string" && input.institution.trim() !== ""
      ? input.institution.trim().slice(0, 80)
      : null;
  const rawKind = input.kind === null || input.kind === undefined ? "checking" : String(input.kind);
  if (!(BANK_KINDS as readonly string[]).includes(rawKind)) {
    throw pwaValidationError("invalid bank account kind", "invalid_kind");
  }
  const rawLast4 =
    typeof input.iban_last4 === "string" && input.iban_last4.trim() !== ""
      ? input.iban_last4.trim().toUpperCase()
      : null;
  if (rawLast4 !== null && !IBAN_LAST4.test(rawLast4)) {
    throw pwaValidationError("iban_last4 must be 4 letters or digits", "invalid_iban_last4");
  }
  const opening = input.opening_balance_minor ?? null;
  if (opening !== null && (!Number.isInteger(opening) || !Number.isSafeInteger(opening))) {
    throw pwaValidationError("invalid opening balance", "invalid_opening_balance");
  }
  return run(deps, async (db) => {
    const { rows: membership } = await db.query(
      `select m.role, a.base_currency,
              exists (
                select 1
                  from module_finances.members o
                 where o.account_id = a.id
                   and o.role = 'owner'
                   and o.state = 'active'
                   and o.user_id is not null
              ) as has_owner
         from module_finances.members m
         join module_finances.accounts a on a.id = m.account_id
        where m.account_id = $1
          and m.user_id = $2
          and m.state = 'active'
        limit 1`,
      [accountId, actor],
    );
    if (!membership[0]) throw new DomainError("not_found");
    if (String(membership[0].role) === "viewer") throw new DomainError("forbidden");
    if (
      !(
        membership[0].has_owner === true ||
        membership[0].has_owner === "t" ||
        membership[0].has_owner === 1
      )
    ) {
      throw new DomainError("conflict", "the account has no active owner", { reason: "orphaned" });
    }
    const baseCurrency = String(membership[0].base_currency).trim().toUpperCase();
    const currency =
      input.currency === null || input.currency === undefined || input.currency === ""
        ? baseCurrency
        : String(input.currency).trim().toUpperCase();
    if (!CURRENCY.test(currency) || currency !== baseCurrency) {
      throw new DomainError("validation_failed", "The bank account currency must match the account base currency", {
        reason: "currency_mismatch",
        expected: baseCurrency,
        received: currency,
      });
    }
    const { rows: existing } = await db.query(
      `select 1
         from module_finances.bank_accounts
        where account_id = $1 and name = $2
        limit 1`,
      [accountId, rawName],
    );
    if (existing[0]) {
      throw new DomainError("conflict", "a bank account with that name exists", {
        reason: "bank_account_exists",
      });
    }
    const now = nowOf(deps).toISOString();
    const { rows } = await db.query(
      `insert into module_finances.bank_accounts
         (account_id, name, institution, kind, currency, iban_last4,
          opening_balance_minor, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $8)
       returning id, account_id, name, institution, kind, currency, iban_last4,
                 opening_balance_minor, statement_reminder_enabled`,
      [accountId, rawName, institution, rawKind, currency, rawLast4, opening, now],
    );
    return toFinancesBankAccountView(rows[0]!);
  });
}
