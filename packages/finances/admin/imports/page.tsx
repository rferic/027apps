import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel } from "../../src/accounts";
import { listImports } from "../../src/imports";

function formatDay(value: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
      new Date(`${value}T00:00:00Z`),
    );
  } catch {
    return value;
  }
}

/**
 * Finances → Imports (spec §10.1): confirmed import records only — period,
 * account, created/skipped, connector/model and checksum. No statement file,
 * row detail or raw extraction exists to show.
 */
export default async function FinancesImportsPage({ context }: { context: ModulePageContext }) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const Link = context.linkComponent ?? "a";
  const rawAccount = context.searchParams.account;
  const requestedAccount =
    typeof rawAccount === "string" ? rawAccount.trim() : "";
  const accounts = await listAccountsForPanel({ db: context.db }, context.caller.userId);
  const selected =
    accounts.find((account) => account.id === requestedAccount && account.is_member) ?? null;
  if (!selected) {
    return (
      <section aria-labelledby="finances-imports-title" className="flex flex-col gap-2">
        <h1 id="finances-imports-title" className="text-base font-bold">
          {tr("Imports")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }
  const imports = await listImports({ db: context.db }, context.caller.userId, {
    accountId: selected.id,
  });
  const scopedAccounts = [selected];
  const accountNames = new Map(scopedAccounts.map((account) => [account.id, account.name]));
  const bankNames = new Map<string, string>();
  for (const account of scopedAccounts) {
    for (const bank of account.bank_accounts) bankNames.set(bank.id, bank.name);
  }
  const accountHref = (route: string) =>
    `/panel/finances/${route}?account=${encodeURIComponent(selected.id)}`;
  const connectorIds = [
    ...new Set(
      imports
        .map((entry) => entry.ai_connector_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const connectorNames = new Map<string, string>();
  if (connectorIds.length > 0) {
    const { rows } = await context.db.query(
      "select id, name from public.ai_connectors where id = any($1::uuid[])",
      [connectorIds],
    );
    for (const row of rows) connectorNames.set(String(row.id), String(row.name));
  }

  function checksumLabel(value: boolean | null, reason: string | null): string {
    if (value === true) return tr("Adds up");
    if (value === false) {
      return reason === "mismatch" ? tr("Does not add up") : tr("Does not add up (reviewed)");
    }
    return reason === "unverifiable" ? tr("Cannot be checked (reviewed)") : tr("Cannot be checked");
  }

  return (
    <section aria-labelledby="finances-imports-title" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="finances-imports-title" className="text-base font-bold">
            {tr("Imports")}
          </h1>
          <p className="text-xs text-muted-foreground">
            {tr("Confirmed import records. Statements are never stored; only confirmed movements are saved.")}
          </p>
        </div>
        <Link
          href={accountHref("import")}
          className="inline-flex min-h-11 items-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("Import a statement")}
        </Link>
      </header>

      {imports.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("No confirmed imports yet.")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{tr("Imports")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Period")}</th>
                <th scope="col" className="px-2 py-2">{tr("Group")}</th>
                <th scope="col" className="px-2 py-2">{tr("Bank account")}</th>
                <th scope="col" className="px-2 py-2">{tr("Created")}</th>
                <th scope="col" className="px-2 py-2">{tr("Skipped")}</th>
                <th scope="col" className="px-2 py-2">{tr("Connector / model")}</th>
                <th scope="col" className="px-2 py-2">{tr("Statement check")}</th>
              </tr>
            </thead>
            <tbody>
              {imports.map((entry) => {
                const connector = entry.ai_connector_id
                  ? connectorNames.get(entry.ai_connector_id) ?? entry.ai_connector_id
                  : null;
                const source = [connector, entry.ai_model].filter((part) => part !== null).join(" · ");
                return (
                  <tr key={entry.id} data-testid={`finances-import-${entry.id}`} className="border-t border-border">
                    <td className="px-2 py-2 whitespace-nowrap">
                      {formatDay(entry.period_start, locale)} → {formatDay(entry.period_end, locale)}
                    </td>
                    <td className="px-2 py-2">{accountNames.get(entry.account_id) ?? entry.account_id}</td>
                    <td className="px-2 py-2">{bankNames.get(entry.bank_account_id) ?? entry.bank_account_id}</td>
                    <td className="px-2 py-2 font-mono tabular-nums">{entry.movements_created}</td>
                    <td className="px-2 py-2 font-mono tabular-nums">{entry.movements_skipped}</td>
                    <td className="px-2 py-2">{source || "—"}</td>
                    <td className="px-2 py-2">
                      {checksumLabel(entry.checksum_ok, entry.checksum_ack_reason)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        {tr("No statement file or extraction detail is stored or shown here.")}
      </p>
    </section>
  );
}
