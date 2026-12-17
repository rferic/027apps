/**
 * Bank-account filter helpers shared by the PWA Finances pages. A group shows
 * the filter only when it has more than one active bank account; a stale or
 * foreign id in the URL falls back to "all" instead of leaking or erroring.
 */
export interface FinancesBankChoice {
  id: string;
  name: string;
}

export function financesBankChoices(
  account: { bank_accounts: readonly { id: string; name: string }[] } | null,
): FinancesBankChoice[] {
  if (!account) return [];
  return account.bank_accounts.map((bank) => ({ id: bank.id, name: bank.name }));
}

export function resolveFinancesBankFilter(
  banks: readonly FinancesBankChoice[],
  raw: unknown,
): string | null {
  if (banks.length <= 1) return null;
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value === "") return null;
  return banks.some((bank) => bank.id === value) ? value : null;
}

/** First string value of a Next search-param entry, or an empty string. */
export function firstParamValue(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

/** Flat string record of the current URL query, for client navigation links. */
export function firstParamRecord(
  query: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    const first = firstParamValue(value);
    if (first !== "") record[key] = first;
  }
  return record;
}
