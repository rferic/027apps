import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { BudgetProgress, BudgetsResult } from "@/lib/finances-client";
import { formatMoney } from "@/lib/app/format";
import {
  budgetBarWidth,
  budgetGroupLabel,
  budgetRemainingText,
  budgetSpentText,
  budgetStatusText,
} from "@/lib/app/budgets";
import { CategoryIcon } from "@/components/finances/category-icon";
import { Badge, type BadgeVariant } from "@/components/ui/badge";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesBudgetsSummaryProps {
  budgets: BudgetsResult | null;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  messages: TranslationMap;
  /** Link to the Presupuestos tab, keeping group, bank filter and month. */
  href: string;
}

function statusVariant(status: BudgetProgress["status"]): BadgeVariant {
  if (status === "exceeded") return "destructive";
  if (status === "warning") return "warning";
  return "success";
}

function barToneClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "bg-destructive";
  if (status === "warning") return "bg-warning";
  return "bg-accent";
}

function statusTextClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "text-destructive";
  if (status === "warning") return "text-warning";
  return "text-success";
}

function SummaryRow({
  budget,
  catalogue,
  money,
  tr,
}: {
  budget: BudgetProgress;
  catalogue: LocalizedCatalogue;
  money: (minor: number) => string;
  tr: Translate;
}) {
  const group = catalogue.groups.find((entry) => entry.key === budget.group_key);
  const label = budgetGroupLabel(budget.group_key, catalogue);
  const width = budgetBarWidth(budget.percent);
  const status = budgetStatusText(budget.status, tr);
  return (
    <li
      className="flex flex-col gap-2 rounded-control border border-border bg-background p-3"
      data-testid={`finances-budget-summary-row-${budget.group_key}`}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {group ? (
            <CategoryIcon
              icon={group.icon}
              colorSlot={group.color_slot}
              size={24}
              iconSize={14}
              testId={`finances-budget-summary-icon-${budget.group_key}`}
            />
          ) : null}
          <span className="min-w-0 break-words text-sm font-semibold">{label}</span>
        </span>
        <span className="flex flex-none items-center gap-2">
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${statusTextClass(budget.status)}`}
            data-testid={`finances-budget-summary-percent-${budget.group_key}`}
          >
            {`${budget.percent}%`}
          </span>
          <Badge
            variant={statusVariant(budget.status)}
            data-testid={`finances-budget-summary-status-${budget.group_key}`}
          >
            {status}
          </Badge>
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`${label}: ${budget.percent}% — ${budgetSpentText(budget, money, tr)}`}
        aria-label={label}
        className="block h-2 w-full overflow-hidden rounded-full bg-muted"
        data-testid={`finances-budget-summary-bar-${budget.group_key}`}
        data-status={budget.status}
      >
        <span
          className={`block h-full rounded-full ${barToneClass(budget.status)}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{budgetSpentText(budget, money, tr)}</span>
        <span data-testid={`finances-budget-summary-remaining-${budget.group_key}`}>
          {budgetRemainingText(budget, money, tr)}
        </span>
      </p>
    </li>
  );
}

/**
 * Compact read-only monthly budgets summary shown on the panel report
 * (Informe). It paints the same progress language as the Presupuestos tab
 * without any edit/add/remove controls and links to the full tab.
 */
export function FinancesBudgetsSummary({
  budgets,
  catalogue,
  locale,
  messages,
  href,
}: FinancesBudgetsSummaryProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const currency = budgets?.currency ?? "EUR";
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const rows = budgets?.budgets ?? [];
  return (
    <section
      aria-labelledby="finances-budgets-summary-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      data-testid="finances-budgets-summary"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="finances-budgets-summary-title" className="text-sm font-bold">
          {tr("Monthly budgets")}
        </h2>
        <a
          href={href}
          data-testid="finances-budgets-summary-link"
          className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("View budgets")}
        </a>
      </header>
      {budgets === null ? (
        <p role="alert" className="text-xs text-muted-foreground" data-testid="finances-budgets-summary-error">
          {tr("Could not load budgets.")}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="finances-budgets-summary-empty">
          {tr("No budgets yet.")}
        </p>
      ) : (
        <ul role="list" className="flex flex-col gap-2" data-testid="finances-budget-summary-list">
          {rows.map((budget) => (
            <SummaryRow
              key={budget.group_key}
              budget={budget}
              catalogue={catalogue}
              money={money}
              tr={tr}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
