import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";

/**
 * Bank-account scoping shared by every group-data read that accepts an
 * optional `bank_account_id` (report, movements, budgets and recurring).
 *
 * The filter is validated before any movement query runs: a malformed id is
 * `validation_failed`, while an unknown bank account, one of another group or
 * one whose group the caller is not an active member of answers `not_found` so
 * the response never leaks whether another household owns that id.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ScopedBankAccount {
  id: string;
  account_id: string;
}

export async function resolveBankAccountFilter(
  db: QueryClient,
  userId: string,
  rawBankAccountId: string,
  accountId?: string | null,
): Promise<ScopedBankAccount> {
  if (typeof rawBankAccountId !== "string" || !UUID.test(rawBankAccountId)) {
    throw new DomainError("validation_failed", "invalid bank account id", {
      reason: "invalid_bank_account_id",
    });
  }
  const { rows } = await db.query(
    `select b.id, b.account_id
       from module_finances.bank_accounts b
       join module_finances.members m
         on m.account_id = b.account_id
        and m.user_id = $2
        and m.state = 'active'
      where b.id = $1
      limit 1`,
    [rawBankAccountId, userId],
  );
  const row = rows[0];
  if (!row) throw new DomainError("not_found");
  const bankAccountId = String(row.id);
  const ownerAccountId = String(row.account_id);
  if (accountId && ownerAccountId !== accountId) throw new DomainError("not_found");
  return { id: bankAccountId, account_id: ownerAccountId };
}
