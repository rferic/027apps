"use client";

import { useRouter } from "next/navigation";

/**
 * PWA bank-account filter of a group workspace. It is rendered only when the
 * group has more than one bank account, keeps the rest of the query (filters,
 * month, drill-down) and resets the movements page when the bank changes.
 */
export function FinancesBankAccountFilter({
  label,
  allLabel,
  banks,
  selectedId,
  basePath,
  query,
}: {
  label: string;
  allLabel: string;
  banks: readonly { id: string; name: string }[];
  selectedId: string | null;
  basePath: string;
  query: Readonly<Record<string, string>>;
}) {
  const router = useRouter();
  if (banks.length <= 1) return null;

  function choose(next: string): void {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === "bank_account" || key === "page") continue;
      if (value !== "") params.set(key, value);
    }
    if (next) params.set("bank_account", next);
    else params.delete("bank_account");
    const search = params.toString();
    router.push(search ? `${basePath}?${search}` : basePath);
  }

  return (
    <label className="app-fin-field">
      <span className="app-field-label">{label}</span>
      <select
        className="app-input app-fin-select"
        data-testid="finances-bank-filter"
        aria-label={label}
        value={selectedId ?? ""}
        onChange={(event) => choose(event.target.value)}
      >
        <option value="">{allLabel}</option>
        {banks.map((bank) => (
          <option key={bank.id} value={bank.id}>
            {bank.name}
          </option>
        ))}
      </select>
    </label>
  );
}
