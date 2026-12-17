import Link from "next/link";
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

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesPwaBudgetsSummaryProps {
  budgets: BudgetsResult | null;
  accountId: string;
  bankAccountId?: string | null;
  month?: string | null;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  messages: TranslationMap;
}

function statusClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "app-fin-budget-status--exceeded";
  if (status === "warning") return "app-fin-budget-status--warning";
  return "app-fin-budget-status--ok";
}

function barClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "app-fin-bar-fill app-fin-bar-fill--exceeded";
  if (status === "warning") return "app-fin-bar-fill app-fin-bar-fill--warning";
  return "app-fin-bar-fill";
}

/** Link to the Presupuestos tab, keeping the group, bank filter and month. */
export function pwaBudgetsHref(
  accountId: string,
  bankAccountId: string | null | undefined,
  month?: string | null,
): string {
  const params = new URLSearchParams({ account: accountId });
  if (bankAccountId) params.set("bank_account", bankAccountId);
  if (month) params.set("budget_month", month);
  return `/app/finances/budgets?${params.toString()}`;
}

/**
 * Compact read-only monthly budgets summary of the PWA report (Informe): the
 * same progress rows and thresholds as the Presupuestos tab, without any
 * edit/add/remove controls, plus a link to manage budgets there.
 */
// eslint-disable-next-line complexity
export function FinancesPwaBudgetsSummary({
  budgets,
  accountId,
  bankAccountId = null,
  month = null,
  catalogue,
  locale,
  messages,
}: FinancesPwaBudgetsSummaryProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const rows = budgets?.budgets ?? [];
  const currency = budgets?.currency ?? "EUR";
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const href = pwaBudgetsHref(accountId, bankAccountId, budgets?.month ?? month);
  return (
    <section className="app-fin-card" data-testid="finances-pwa-budgets-summary">
      <div className="app-fin-card-head">
        <h2 className="app-fin-card-title">{tr("Monthly budgets")}</h2>
        <Link
          className="app-btn app-btn--ghost"
          href={href}
          data-testid="finances-pwa-budgets-summary-link"
        >
          {tr("View budgets")}
        </Link>
      </div>
      {budgets === null ? (
        <p className="app-fin-note">{tr("Could not load budgets.")}</p>
      ) : rows.length === 0 ? (
        <p className="app-fin-note" data-testid="finances-pwa-budgets-summary-empty">
          {tr("No budgets yet.")}
        </p>
      ) : (
        <ul role="list" className="app-fin-report-list">
          {rows.map((budget) => {
            const group = catalogue.groups.find((entry) => entry.key === budget.group_key);
            const label = budgetGroupLabel(budget.group_key, catalogue);
            const width = budgetBarWidth(budget.percent);
            const status = budgetStatusText(budget.status, tr);
            return (
              <li
                key={budget.group_key}
                className="app-fin-report-row app-fin-budget-row"
                data-testid={`finances-pwa-budget-summary-row-${budget.group_key}`}
              >
                <span className="app-fin-report-row-head">
                  <span className="app-fin-report-name app-fin-category-inline">
                    {group ? (
                      <CategoryIcon
                        icon={group.icon}
                        colorSlot={group.color_slot}
                        size={20}
                        iconSize={12}
                      />
                    ) : null}
                    <span>{label}</span>
                  </span>
                  <span className={`app-fin-budget-status ${statusClass(budget.status)}`}>
                    {budget.percent}% · {status}
                  </span>
                </span>
                <span
                  className="app-fin-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={width}
                  aria-valuetext={`${label}: ${budget.percent}% — ${budgetSpentText(budget, money, tr)}`}
                  aria-label={label}
                  data-testid={`finances-pwa-budget-summary-bar-${budget.group_key}`}
                  data-status={budget.status}
                >
                  <span className={barClass(budget.status)} style={{ width: `${width}%` }} />
                </span>
                <span className="app-fin-budget-meta">
                  <span>{budgetSpentText(budget, money, tr)}</span>
                  <span>{budgetRemainingText(budget, money, tr)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
