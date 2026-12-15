import type { ImportAccountOption, ImportOptions } from "@027apps/finances/movements.js";

/**
 * The account the import flow starts with. An explicit `?account=` wins, even
 * for a viewer (the page explains why extraction is disabled); otherwise the
 * first writable account is chosen, then the first account. Tabs and the
 * upload form both resolve through this helper so they never disagree.
 */
export function resolveImportAccount(
  options: ImportOptions,
  requested: string | null | undefined,
): ImportAccountOption | null {
  const found = requested ? options.accounts.find((entry) => entry.id === requested) : undefined;
  if (found) return found;
  return options.accounts.find((entry) => entry.role !== "viewer") ?? options.accounts[0] ?? null;
}

/**
 * Shared account and bank account names for an import review or result.
 * The API carries ids only; the options loaded with the page carry the names.
 */
export function importDestination(
  options: ImportOptions,
  accountId: string,
  bankAccountId: string,
): { accountName: string; bankName: string } {
  const account = options.accounts.find((entry) => entry.id === accountId) ?? null;
  const bank = account?.bank_accounts.find((entry) => entry.id === bankAccountId) ?? null;
  return { accountName: account?.name ?? "—", bankName: bank?.name ?? "—" };
}
