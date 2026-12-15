import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinanzasDeps, MemberRole } from "./members";

/**
 * Shared accounts visible to a caller (spec §11.2, task 14). Reads are filtered
 * through active membership and never select the bank profile, the opening
 * balance or any IBAN data: the MCP summary lists only what an assistant needs
 * to choose an account and a bank account.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function requireUserId(value: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", "invalid user id");
  return value;
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

/** The caller's non-archived shared accounts and their non-archived bank accounts. */
export async function listAccounts(
  deps: FinanzasDeps,
  userId: string,
): Promise<SharedAccountSummary[]> {
  const normalizedUser = requireUserId(userId);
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

export type BankAccountKind = "checking" | "savings" | "card" | "cash";

const BANK_KINDS: readonly BankAccountKind[] = ["checking", "savings", "card", "cash"];
const CURRENCY = /^[A-Z]{3}$/;
const IBAN_LAST4 = /^[A-Z0-9]{4}$/;

export interface BankAccountView {
  id: string;
  account_id: string;
  name: string;
  institution: string | null;
  kind: BankAccountKind;
  currency: string;
  iban_last4: string | null;
  opening_balance_minor: number | null;
}

export interface FinanzasAccountView {
  id: string;
  name: string;
  base_currency: string;
  role: MemberRole;
  /** True when the account has no active owner with an account. */
  orphaned: boolean;
  bank_accounts: BankAccountView[];
}

export interface CurrencyOptions {
  default_currency: string;
  enabled: string[];
}

export interface CreateAccountInput {
  name: string;
  base_currency: string;
}

export interface CreatedAccount {
  id: string;
  name: string;
  base_currency: string;
  role: "owner";
}

export interface CreateBankAccountInput {
  name: string;
  institution?: string | null;
  kind?: string | null;
  currency?: string | null;
  iban_last4?: string | null;
  opening_balance_minor?: number | null;
}

function requireId(value: string, name: string, code: "validation_failed" | "not_found" = "validation_failed"): string {
  if (!UUID.test(value)) throw new DomainError(code, `invalid ${name}`);
  return value;
}

function nowOf(deps: FinanzasDeps): Date {
  return deps.now?.() ?? new Date();
}

function run<T>(deps: FinanzasDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function validationError(message: string, reason: string, extra: Record<string, unknown> = {}): DomainError {
  return new DomainError("validation_failed", message, { reason, ...extra });
}

function trimmedName(value: unknown, max: number, field: string): string {
  if (typeof value !== "string") throw validationError(`invalid ${field}`, `invalid_${field}`);
  const name = value.trim();
  if (name.length < 1 || name.length > max) {
    throw validationError(`invalid ${field}`, `invalid_${field}`);
  }
  return name;
}

function optionalText(value: unknown, max: number, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw validationError(`invalid ${field}`, `invalid_${field}`);
  const text = value.trim();
  if (text === "") return null;
  if (text.length > max) throw validationError(`invalid ${field}`, `invalid_${field}`);
  return text;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? null : Number(value);
}

function toBankAccountView(row: Record<string, unknown>): BankAccountView {
  const rawKind = String(row.kind ?? "checking");
  const kind = (BANK_KINDS as readonly string[]).includes(rawKind)
    ? (rawKind as BankAccountKind)
    : "checking";
  const opening = nullableNumber(row.opening_balance_minor);
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    name: String(row.name),
    institution: row.institution === null || row.institution === undefined ? null : String(row.institution),
    kind,
    currency: String(row.currency).trim(),
    iban_last4: row.iban_last4 === null || row.iban_last4 === undefined ? null : String(row.iban_last4),
    opening_balance_minor: opening === null || Number.isNaN(opening) ? null : opening,
  };
}

/** Detailed accounts for the PWA: orphaned flag plus each bank account's last4 and opening balance. */
export async function listAccountsDetailed(
  deps: FinanzasDeps,
  userId: string,
): Promise<FinanzasAccountView[]> {
  const normalizedUser = requireId(userId, "user id");
  const { rows } = await deps.db.query(
    `select a.id, a.name, a.base_currency, m.role,
            exists (
              select 1
                from module_finanzas.members o
               where o.account_id = a.id
                 and o.role = 'owner'
                 and o.state = 'active'
                 and o.user_id is not null
            ) as has_owner
       from module_finanzas.accounts a
       join module_finanzas.members m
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
            opening_balance_minor
       from module_finanzas.bank_accounts
      where account_id = any($1::uuid[]) and archived_at is null
      order by name asc, id asc`,
    [accountIds],
  );
  const banks = bankRows.map(toBankAccountView);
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
export async function listCurrencyOptions(deps: FinanzasDeps): Promise<CurrencyOptions> {
  const { rows } = await deps.db.query(
    "select code from public.currencies where enabled = true order by code asc",
  );
  const enabled = rows.map((row) => String(row.code));
  const { rows: settingRows } = await deps.db.query(
    "select value from public.settings where key = 'finanzas.default_currency'",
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

/**
 * Creates a shared account with the caller as its first (and effective)
 * owner. The currency is validated against the instance's enabled list
 * (spec §4.6) before inserting anything.
 */
export async function createAccount(
  deps: FinanzasDeps,
  userId: string,
  input: CreateAccountInput,
): Promise<CreatedAccount> {
  const actor = requireId(userId, "user id");
  const name = trimmedName(input.name, 80, "name");
  const currency = String(input.base_currency ?? "").trim().toUpperCase();
  if (!CURRENCY.test(currency)) throw validationError("invalid currency", "invalid_currency");
  return run(deps, async (db) => {
    const { rows: currencies } = await db.query(
      "select enabled from public.currencies where code = $1",
      [currency],
    );
    if (!currencies[0] || currencies[0].enabled !== true) {
      throw validationError("The currency is not enabled on this instance", "currency_disabled", {
        currency,
      });
    }
    const now = nowOf(deps).toISOString();
    const { rows: created } = await db.query(
      `insert into module_finanzas.accounts
         (name, base_currency, created_by, created_at, updated_at)
       values ($1, $2, $3, $4, $4)
       returning id`,
      [name, currency, actor, now],
    );
    const accountId = String(created[0]?.id);
    const { rows: members } = await db.query(
      `insert into module_finanzas.members
         (account_id, user_id, role, state, joined_at, created_at, updated_at)
       values ($1, $2, 'owner', 'active', $3, $3, $3)
       returning id`,
      [accountId, actor, now],
    );
    await db.query(
      `insert into module_finanzas.member_events
         (account_id, member_id, action, actor_id, detail)
       values ($1, $2, 'added', $3, $4::jsonb)`,
      [accountId, String(members[0]?.id), actor, JSON.stringify({ role_after: "owner" })],
    );
    return { id: accountId, name, base_currency: currency, role: "owner" as const };
  });
}

/**
 * Adds a bank account to a shared account. Its currency must equal the
 * account's base currency (v1 has no conversion, spec §4.6); only the last
 * four characters of the IBAN may be stored, never the full IBAN.
 */
export async function createBankAccount(
  deps: FinanzasDeps,
  userId: string,
  rawAccountId: string,
  input: CreateBankAccountInput,
): Promise<BankAccountView> {
  const actor = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  const name = trimmedName(input.name, 80, "name");
  const institution = optionalText(input.institution, 80, "institution");
  const rawKind = input.kind === null || input.kind === undefined ? "checking" : String(input.kind);
  if (!(BANK_KINDS as readonly string[]).includes(rawKind)) {
    throw validationError("invalid bank account kind", "invalid_kind");
  }
  const ibanLast4 = optionalText(input.iban_last4, 4, "iban_last4");
  const iban = ibanLast4 === null ? null : ibanLast4.toUpperCase();
  if (iban !== null && !IBAN_LAST4.test(iban)) {
    throw validationError("iban_last4 must be 4 letters or digits", "invalid_iban_last4");
  }
  const opening = input.opening_balance_minor ?? null;
  if (opening !== null && (!Number.isInteger(opening) || !Number.isSafeInteger(opening))) {
    throw validationError("invalid opening balance", "invalid_opening_balance");
  }
  return run(deps, async (db) => {
    const { rows: membership } = await db.query(
      `select m.role, a.base_currency,
              exists (
                select 1
                  from module_finanzas.members o
                 where o.account_id = a.id
                   and o.role = 'owner'
                   and o.state = 'active'
                   and o.user_id is not null
              ) as has_owner
         from module_finanzas.members m
         join module_finanzas.accounts a on a.id = m.account_id
        where m.account_id = $1
          and m.user_id = $2
          and m.state = 'active'
        limit 1`,
      [accountId, actor],
    );
    if (!membership[0]) throw new DomainError("not_found");
    if (String(membership[0].role) === "viewer") throw new DomainError("forbidden");
    if (!(membership[0].has_owner === true || membership[0].has_owner === "t" || membership[0].has_owner === 1)) {
      throw new DomainError("conflict", "the account has no active owner", { reason: "orphaned" });
    }
    const baseCurrency = String(membership[0].base_currency).trim().toUpperCase();
    const currency = (input.currency === null || input.currency === undefined || input.currency === ""
      ? baseCurrency
      : String(input.currency).trim().toUpperCase()
    );
    if (!CURRENCY.test(currency) || currency !== baseCurrency) {
      throw validationError(
        "The bank account currency must match the account base currency",
        "currency_mismatch",
        { expected: baseCurrency, received: currency },
      );
    }
    const { rows: existing } = await db.query(
      `select 1
         from module_finanzas.bank_accounts
        where account_id = $1 and name = $2
        limit 1`,
      [accountId, name],
    );
    if (existing[0]) {
      throw new DomainError("conflict", "a bank account with that name exists", {
        reason: "bank_account_exists",
      });
    }
    const now = nowOf(deps).toISOString();
    const { rows } = await db.query(
      `insert into module_finanzas.bank_accounts
         (account_id, name, institution, kind, currency, iban_last4,
          opening_balance_minor, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $8)
       returning id, account_id, name, institution, kind, currency, iban_last4,
                 opening_balance_minor`,
      [accountId, name, institution, rawKind, currency, iban, opening, now],
    );
    return toBankAccountView(rows[0]!);
  });
}
