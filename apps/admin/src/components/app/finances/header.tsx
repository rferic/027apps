import Link from "next/link";
import type { ReactNode } from "react";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import type { FinancesTabLabels } from "@/lib/app/finances-labels";

/** The sections inside the Finances module, as top pills under the header. */
export type FinancesTab =
  | "movements"
  | "report"
  | "budgets"
  | "recurring"
  | "bank-accounts"
  | "members";

export type { FinancesTabLabels };

function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

/** Back to Modules, the module's branded tile and its title. */
export function FinancesHeader({
  title,
  icon,
  moduleName,
  backLabel,
}: {
  title: string;
  icon: { color: string; svg: string | null };
  moduleName?: string;
  backLabel: string;
}) {
  return (
    <header className="app-page-head app-owe-head app-fin-head">
      <Link className="app-icon-button" href="/app/modules" aria-label={backLabel}>
        <BackIcon />
      </Link>
      <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
        {icon.svg ? (
          <ModuleGlyph svg={icon.svg} size={18} />
        ) : (
          moduleFallback({ key: "finances", name: moduleName ?? "Finanzas" })
        )}
      </span>
      <div className="app-page-head-text app-page-head-text--grow">
        <h1 className="app-page-title">{title}</h1>
      </div>
    </header>
  );
}

function tabHref(
  tab: FinancesTab,
  accountId: string | null,
  bankAccountId: string | null,
): string {
  const base =
    tab === "movements"
      ? "/app/finances/movements"
      : tab === "report"
        ? "/app/finances/report"
        : tab === "budgets"
          ? "/app/finances/budgets"
          : tab === "recurring"
            ? "/app/finances/recurring"
            : tab === "bank-accounts"
              ? "/app/finances/bank-accounts"
              : "/app/finances/members";
  const params = new URLSearchParams();
  if (accountId) params.set("account", accountId);
  if (bankAccountId) params.set("bank_account", bankAccountId);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** `/app/finances/import` for the selected group, keeping the bank filter when it applies. */
export function financesImportHref(
  accountId: string,
  bankAccountId: string | null = null,
): string {
  const params = new URLSearchParams({ account: accountId });
  if (bankAccountId) params.set("bank_account", bankAccountId);
  return `/app/finances/import?${params.toString()}`;
}

function ImportIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4 19h16" />
    </svg>
  );
}

/**
 * The module-wide "Import statement" action, shown inside a group on every
 * Finanzas page. Importing is an action, not a browse section.
 */
export function FinancesImportButton({
  href,
  label,
}: {
  href: string;
  label: string;
}) {
  return (
    <Link
      className="app-btn app-btn--primary app-fin-import-action"
      href={href}
      data-testid="finances-open-import"
    >
      <ImportIcon />
      <span>{label}</span>
    </Link>
  );
}

/**
 * The module's own navigation: a scrollable row of pills under the header,
 * never a second bottom bar. The app shell keeps Inicio / Módulos / Ajustes.
 */
export function FinancesTabs({
  current,
  accountId,
  bankAccountId = null,
  labels,
}: {
  current: FinancesTab;
  accountId: string | null;
  bankAccountId?: string | null;
  labels: FinancesTabLabels;
}) {
  const tabs: Array<{ key: FinancesTab; label: string }> = [
    { key: "movements", label: labels.movements },
    { key: "report", label: labels.report },
    { key: "budgets", label: labels.budgets },
    { key: "recurring", label: labels.recurring },
    { key: "bank-accounts", label: labels.bankAccounts },
    { key: "members", label: labels.members },
  ];
  return (
    <nav className="app-fin-tabs" aria-label={labels.navigation}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          className="app-fin-tab"
          href={tabHref(tab.key, accountId, bankAccountId)}
          aria-current={current === tab.key ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Group workspace bar: goes back to the group list (module root), names the
 * entered group and hosts the shared bank-account filter when it applies.
 */
export function FinancesGroupBar({
  groupName,
  changeLabel,
  importHref,
  importLabel,
  children,
}: {
  groupName: string;
  changeLabel: string;
  importHref?: string;
  importLabel?: string;
  children?: ReactNode;
}) {
  return (
    <section className="app-fin-groupbar" aria-label={groupName}>
      <div className="app-fin-groupbar-head">
        <Link className="app-fin-link-button" href="/app/finances">
          ← {changeLabel}
        </Link>
        <span className="app-fin-groupbar-name">{groupName}</span>
      </div>
      {children || importHref ? (
        <div className="app-fin-groupbar-actions">
          {children}
          {importHref && importLabel ? (
            <FinancesImportButton href={importHref} label={importLabel} />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** The account switcher as compact pills, shown when the caller has more than one. */
export function FinancesAccountPicker({
  label,
  accounts,
  selectedId,
}: {
  label: string;
  accounts: readonly { id: string; name: string; href: string }[];
  selectedId: string | null;
}) {
  if (accounts.length <= 1) return null;
  return (
    <nav className="app-fin-accounts" aria-label={label}>
      {accounts.map((account) => (
        <Link
          key={account.id}
          className="app-fin-account-pill"
          href={account.href}
          aria-current={account.id === selectedId ? "page" : undefined}
        >
          {account.name}
        </Link>
      ))}
    </nav>
  );
}
