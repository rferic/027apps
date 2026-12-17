"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/select";

/**
 * Shared bank-account filter of a group workspace. It is rendered only when
 * the selected group has more than one active bank account; "All" clears the
 * `bank_account` query param and the filter is kept while moving inside the
 * same group. Changing it resets the movements page so the list stays valid.
 */
export function FinancesBankAccountFilter({
  label,
  allLabel,
  banks,
  selectedId,
  basePath,
  accountId,
  query,
}: {
  label: string;
  allLabel: string;
  banks: readonly { id: string; name: string }[];
  selectedId: string | null;
  basePath: string;
  accountId: string;
  query: Readonly<Record<string, string>>;
}) {
  const router = useRouter();
  if (banks.length <= 1) return null;

  function choose(next: string): void {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === "account" || key === "bank_account" || key === "page" || key === "mpage") continue;
      if (value !== "") params.set(key, value);
    }
    params.set("account", accountId);
    if (next) params.set("bank_account", next);
    const search = params.toString();
    router.push(search ? `${basePath}?${search}` : basePath);
  }

  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">
      {label}
      <Select
        value={selectedId ?? ""}
        data-testid="finances-bank-account-filter"
        aria-label={label}
        onChange={(event) => choose(event.target.value)}
        className="min-w-[12rem]"
      >
        <option value="">{allLabel}</option>
        {banks.map((bank) => (
          <option key={bank.id} value={bank.id}>
            {bank.name}
          </option>
        ))}
      </Select>
    </label>
  );
}
