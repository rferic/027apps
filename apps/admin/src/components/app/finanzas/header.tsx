import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import type { FinanzasTabLabels } from "@/lib/app/finanzas-labels";

/** The four sections inside the Finanzas module, as top pills under the header. */
export type FinanzasTab = "overview" | "import" | "movements" | "report";

export type { FinanzasTabLabels };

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
export function FinanzasHeader({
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
          moduleFallback({ key: "finanzas", name: moduleName ?? "Finanzas" })
        )}
      </span>
      <div className="app-page-head-text app-page-head-text--grow">
        <h1 className="app-page-title">{title}</h1>
      </div>
    </header>
  );
}

function tabHref(tab: FinanzasTab, accountId: string | null): string {
  const base =
    tab === "overview"
      ? "/app/finanzas"
      : tab === "import"
        ? "/app/finanzas/import"
        : tab === "movements"
          ? "/app/finanzas/movements"
          : "/app/finanzas/report";
  if (!accountId) return base;
  return `${base}?account=${encodeURIComponent(accountId)}`;
}

/**
 * The module's own navigation: a scrollable row of pills under the header,
 * never a second bottom bar. The app shell keeps Inicio / Módulos / Ajustes.
 */
export function FinanzasTabs({
  current,
  accountId,
  labels,
}: {
  current: FinanzasTab;
  accountId: string | null;
  labels: FinanzasTabLabels;
}) {
  const tabs: Array<{ key: FinanzasTab; label: string }> = [
    { key: "overview", label: labels.overview },
    { key: "import", label: labels.import },
    { key: "movements", label: labels.movements },
    { key: "report", label: labels.report },
  ];
  return (
    <nav className="app-fin-tabs" aria-label={labels.navigation}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          className="app-fin-tab"
          href={tabHref(tab.key, accountId)}
          aria-current={current === tab.key ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** The account switcher as compact pills, shown when the caller has more than one. */
export function FinanzasAccountPicker({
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
