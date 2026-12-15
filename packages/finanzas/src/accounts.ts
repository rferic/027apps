import { DomainError } from "@027apps/core/errors.js";
import type { FinanzasDeps, MemberRole } from "./members.js";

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
