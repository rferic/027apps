import type {
  ImportAccountOption,
  ImportBankAccountOption,
  ImportOptions,
} from "@027apps/finances/movements.js";

export interface CreatedAccountOption {
  id: string;
  name: string;
  base_currency: string;
  role: ImportAccountOption["role"];
}

export type CreatedBankAccountOption = ImportBankAccountOption;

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

/** Adds a newly created account to the import options without a reload. */
export function addImportAccount(
  options: ImportOptions,
  created: CreatedAccountOption,
): ImportOptions {
  if (options.accounts.some((entry) => entry.id === created.id)) return options;
  return {
    ...options,
    accounts: [...options.accounts, { ...created, bank_accounts: [] }],
  };
}

/** Adds a newly created bank account to its shared account in the import options. */
export function addImportBankAccount(
  options: ImportOptions,
  accountId: string,
  created: CreatedBankAccountOption,
): ImportOptions {
  let changed = false;
  const accounts = options.accounts.map((account) => {
    if (account.id !== accountId) return account;
    if (account.bank_accounts.some((bank) => bank.id === created.id)) return account;
    changed = true;
    return { ...account, bank_accounts: [...account.bank_accounts, created] };
  });
  return changed ? { ...options, accounts } : options;
}
