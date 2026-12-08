import type { GroupSummary } from "@027apps/owe-no/domain/summary.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { BalanceTone } from "./format";
import { balanceTone, formatMoney } from "./format";
import type { Translator } from "./types";

/**
 * The summary tab, already worded and measured for the client. It reads the
 * server's `groupSummary` as-is: the month total is not rebuilt from a page of
 * movements, and a person's net is the same balance the Balances tab paints.
 * The only decision taken here is presentation: a category with no expenses is
 * left out instead of drawn with a zero, because a zero row carries nothing.
 */

export interface SummaryCategoryRow {
  key: string;
  name: string;
  amount: number;
  amountLabel: string;
  /** Share of the period's total, 0–100. */
  percent: number;
  /** Bar width against the biggest category, 0–1. */
  fraction: number;
}

export interface SummaryPersonRow {
  id: string;
  name: string;
  /** Paid this month, from the server summary. */
  paidLabel: string;
  /** Consumed this month, from the server summary. */
  consumedLabel: string;
  /** The member's live balance, the same figure as the Balances tab. */
  net: number;
  netLabel: string;
  tone: BalanceTone;
  paidFraction: number;
  consumedFraction: number;
}

export interface SummaryMonthsRow {
  key: string;
  /** Short month, uppercase, for the axis. */
  label: string;
  /** Month and year, for the accessible name. */
  fullLabel: string;
  amountLabel: string;
  fraction: number;
  breakdown: Array<{ key: string; name: string; percent: number }>;
}

export interface SummaryReport {
  monthTotalLabel: string;
  expensesTotalLabel: string;
  deltaPercent: number | null;
  categories: SummaryCategoryRow[];
  historyCategories: SummaryCategoryRow[];
  people: SummaryPersonRow[];
  months: SummaryMonthsRow[];
}

function monthParts(month: string): { year: number; index: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const index = Number(match[2]);
  if (index < 1 || index > 12) return null;
  return { year, index };
}

function monthLabel(month: string, locale: Locale): string {
  const parts = monthParts(month);
  if (!parts) return month;
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  })
    .format(new Date(Date.UTC(parts.year, parts.index - 1, 1)))
    .toUpperCase();
}

function fullMonthLabel(month: string, locale: Locale): string {
  const parts = monthParts(month);
  if (!parts) return month;
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parts.year, parts.index - 1, 1)));
}

function categoryRows(
  entries: readonly { name: string; total: number }[],
  periodTotal: number,
  money: { currency: string; locale: Locale; tr: Translator },
): SummaryCategoryRow[] {
  const visible = entries.filter((entry) => entry.total > 0);
  const max = Math.max(1, ...visible.map((entry) => entry.total));
  return visible.map((entry) => ({
    key: entry.name || "none",
    name: entry.name || money.tr("No category"),
    amount: entry.total,
    amountLabel: formatMoney(entry.total, money.currency, money.locale),
    percent: Math.round((entry.total / Math.max(1, periodTotal)) * 100),
    fraction: entry.total / max,
  }));
}

/** Signed money for a person's balance: "+€12.00", "−€8.00", "€0.00". */
function signedMoney(amount: number, currency: string, locale: Locale): string {
  if (amount === 0) return formatMoney(0, currency, locale);
  const sign = amount > 0 ? "+" : "−";
  return sign + formatMoney(Math.abs(amount), currency, locale);
}

export function summaryReport(input: {
  summary: GroupSummary;
  balances: ReadonlyMap<string, number>;
  currency: string;
  locale: Locale;
  tr: Translator;
}): SummaryReport {
  const { summary, balances, currency, locale, tr } = input;

  const peopleMax = Math.max(
    1,
    ...summary.people_totals.flatMap((person) => [person.paid, person.consumed]),
  );
  const people = summary.people_totals.map((person) => {
    const net = balances.get(person.member_id) ?? 0;
    return {
      id: person.member_id,
      name: person.name,
      paidLabel: formatMoney(person.paid, currency, locale),
      consumedLabel: formatMoney(person.consumed, currency, locale),
      net,
      netLabel: signedMoney(net, currency, locale),
      tone: balanceTone(net),
      paidFraction: person.paid / peopleMax,
      consumedFraction: person.consumed / peopleMax,
    };
  });

  const monthsMax = Math.max(1, ...summary.months.map((entry) => entry.total));
  const months = summary.months.map((entry) => ({
    key: entry.month,
    label: monthLabel(entry.month, locale),
    fullLabel: fullMonthLabel(entry.month, locale),
    amountLabel: formatMoney(entry.total, currency, locale),
    fraction: entry.total / monthsMax,
    breakdown: entry.categories.map((category) => ({
      key: category.name || "none",
      name: category.name || tr("No category"),
      percent: Math.round((category.total / Math.max(1, entry.total)) * 100),
    })),
  }));

  const deltaPercent =
    summary.previous_month_total > 0
      ? Math.round(
          ((summary.month_total - summary.previous_month_total) /
            summary.previous_month_total) *
            100,
        )
      : null;

  return {
    monthTotalLabel: formatMoney(summary.month_total, currency, locale),
    expensesTotalLabel: formatMoney(summary.expenses_total, currency, locale),
    deltaPercent,
    categories: categoryRows(summary.category_totals, summary.month_total, {
      currency,
      locale,
      tr,
    }),
    historyCategories: categoryRows(summary.category_history, summary.expenses_total, {
      currency,
      locale,
      tr,
    }),
    people,
    months,
  };
}
