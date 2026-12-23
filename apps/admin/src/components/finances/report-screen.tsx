"use client";

import { useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { FinancesReportScreenInjection } from "@027apps/finances/admin/report/page";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ReportCategoryGroup } from "@027apps/finances/report.js";
import {
  formatReportPercent,
  reportSharePercent,
} from "@027apps/finances/report-csv.js";
import {
  cleanReportFilters,
  emptyReportFilters,
  hasReportFilters,
  lastTwelveMonthsRange,
  reportQueryString,
  type FinancesReportFilters,
} from "@027apps/finances/report-query.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  financesAxisTicks,
  financesMonthlyTrendSeries,
  formatCompactMoney,
} from "@/lib/app/finances-report";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { CategoryIcon } from "@/components/finances/category-icon";
import { DateRangePicker } from "@/components/finances/date-range-picker";
import { FinancesBudgetsSummary } from "@/components/finances/budgets-summary";
import { FinancesDrillLink } from "@/components/finances/report-drill-link";
import { financesCategoryLookup, financesGroupLookup } from "@/lib/finances-category";
import { DialogActions } from "@/components/ui/action-dock";

type Translate = (text: string, params?: Record<string, string | number>) => string;

const FILTER_VALUE_KEYS: Readonly<Record<string, string>> = {
  one_off: "Regular expense",
  subscription: "Subscription",
  refund: "Refund",
  fee: "Fee",
  transfer: "Transfer",
  yes: "Yes",
  no: "No",
  fixed: "Fixed",
  variable: "Variable",
  me: "Me",
  partner: "Partner",
  children: "Children",
  household: "Household",
  others: "Others",
  pending: "Pending",
  none: "Not set",
};

function filterValueLabel(value: string, tr: Translate): string {
  const key = FILTER_VALUE_KEYS[value];
  return key ? tr(key) : value;
}

function groupLabel(key: string, catalogue: LocalizedCatalogue, tr: Translate): string {
  const group = catalogue.groups.find((entry) => entry.key === key);
  return group ? group.label : tr(key);
}

function leafLabel(key: string, catalogue: LocalizedCatalogue, tr: Translate): string {
  const leaf = catalogue.leaves.find((entry) => entry.key === key);
  return leaf ? leaf.label : tr(key);
}

function categoryFilterLabel(
  key: string,
  catalogue: LocalizedCatalogue,
  tr: Translate,
): string {
  const group = catalogue.groups.find((entry) => entry.key === key);
  if (group) return group.label;
  return leafLabel(key, catalogue, tr);
}

function expandCategories(categories: readonly string[], catalogue: LocalizedCatalogue): string[] {
  const leaves = new Set<string>();
  for (const key of categories) {
    const group = catalogue.groups.find((entry) => entry.key === key);
    const expanded = group
      ? catalogue.leaves.filter((leaf) => leaf.group_key === group.key).map((leaf) => leaf.key)
      : [key];
    for (const leafKey of expanded) leaves.add(leafKey);
  }
  return [...leaves];
}

/** Percentage of `amount` over `total` as a clamped 0-100 fill width. */
function sharePercent(amount: number, total: number): number {
  if (total === 0) return 0;
  const fraction = Math.max(0, Math.min(1, Math.abs(amount / total)));
  return Math.round(fraction * 100);
}

function ShareBar({
  amount,
  total,
  testId,
}: {
  amount: number;
  total: number;
  testId: string;
}) {
  const negative = total !== 0 && amount / total < 0;
  return (
    <span
      aria-hidden="true"
      className="block h-1.5 w-12 overflow-hidden rounded-full bg-muted"
      data-testid={testId}
    >
      <span
        className={`block h-full rounded-full ${negative ? "bg-destructive" : "bg-accent"}`}
        style={{ width: `${sharePercent(amount, total)}%` }}
      />
    </span>
  );
}

function byMagnitude<T extends { amount_minor: number }>(
  rows: readonly T[],
  labelOf: (row: T) => string,
): T[] {
  return [...rows].sort(
    (left, right) =>
      Math.abs(right.amount_minor) - Math.abs(left.amount_minor) ||
      labelOf(left).localeCompare(labelOf(right)),
  );
}

function monthShortLabel(locale: Locale, index: number): string {
  try {
    return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, index, 1)),
    );
  } catch {
    return String(index + 1);
  }
}

function trendMonthLabel(month: string, locale: Locale, style: "short" | "long"): string {
  const match = /^(\d{4})-(\d{2})/.exec(month);
  if (!match) return month;
  try {
    return new Intl.DateTimeFormat(locale, {
      month: style === "long" ? "long" : "short",
      ...(style === "long" ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
  } catch {
    return month;
  }
}

// eslint-disable-next-line complexity
function MonthlyTrendSection({
  report,
  catalogue,
  tr,
  locale,
  money,
  leafOverride = null,
}: {
  report: FinancesReportScreenInjection["report"];
  catalogue: LocalizedCatalogue;
  tr: Translate;
  locale: Locale;
  money: (amountMinor: number) => string;
  leafOverride?: {
    key: string;
    label: string;
    groupKey: string;
    icon: string;
    colorSlot: string;
  } | null;
}) {
  const series = financesMonthlyTrendSeries(report.monthly_categories);
  const groupEntry = (key: string) =>
    leafOverride && key === leafOverride.groupKey
      ? { icon: leafOverride.icon, color_slot: leafOverride.colorSlot }
      : financesGroupLookup(key, catalogue);
  const groupName = (key: string) =>
    leafOverride && key === leafOverride.groupKey
      ? leafOverride.label
      : (financesGroupLookup(key, catalogue)?.label ?? key);
  const labelStep =
    series.months.length > 12 ? Math.ceil(series.months.length / 12) : 1;
  const currency = report.currencies[0] ?? "EUR";
  const [pinnedMonth, setPinnedMonth] = useState<string | null>(null);
  const [previewMonth, setPreviewMonth] = useState<string | null>(null);
  const activeKey = previewMonth ?? pinnedMonth;
  const activeMonth = series.months.find((month) => month.month === activeKey) ?? null;
  const ticks = financesAxisTicks(series.max_stack_minor);
  const topTick = Math.max(1, ticks[ticks.length - 1] ?? 1);
  function clearSelection() {
    setPinnedMonth(null);
    setPreviewMonth(null);
  }
  return (
    <section
      aria-labelledby="finances-report-monthly-title"
      className={cardClass}
      data-testid="finances-report-monthly"
    >
      <h2 id="finances-report-monthly-title" className="text-sm font-bold">
        {tr("Monthly trend")}
      </h2>
      <p className="text-xs text-muted-foreground">
        {tr("Personal spending per month, stacked by category group.")}
      </p>
      {series.empty ? (
        <p
          role="status"
          className="text-xs text-muted-foreground"
          data-testid="finances-report-monthly-empty"
        >
          {tr("No spending in this period.")}
        </p>
      ) : (
        <>
          <div className="flex items-start gap-1">
            <div
              className="relative h-24 w-9 shrink-0 text-[9px] leading-3 text-muted-foreground"
              role="img"
              aria-label={`${tr("Amount axis")}: ${formatCompactMoney(topTick, currency, locale)}`}
              data-testid="finances-report-monthly-axis"
            >
              {ticks.map((tick, index) => (
                <span
                  key={tick}
                  className="absolute right-0 translate-y-1/2 whitespace-nowrap tabular-nums"
                  style={{ bottom: `${(tick / topTick) * 100}%` }}
                  data-testid={`finances-report-monthly-axis-${index}`}
                >
                  {formatCompactMoney(tick, currency, locale)}
                </span>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-24"
                aria-hidden="true"
              >
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute inset-x-0 border-t border-border opacity-70"
                    style={{ bottom: `${(tick / topTick) * 100}%` }}
                  />
                ))}
              </div>
              <div
                className="relative flex items-end gap-1"
                role="group"
                aria-label={tr("Monthly trend")}
                onKeyDown={(event) => {
                  if (event.key === "Escape") clearSelection();
                }}
              >
                {series.months.map((month, index) => {
                  const longMonth = trendMonthLabel(month.month, locale, "long");
                  const segmentsText = month.segments
                    .map(
                      (segment) =>
                        `${groupName(segment.key)} ${money(segment.amount_minor)}`,
                    )
                    .join(", ");
                  const monthAria = `${longMonth}: ${money(month.total_minor)}${segmentsText ? ` — ${segmentsText}` : ""}`;
                  const height = Math.round(
                    (month.stack_total_minor / series.max_stack_minor) * 100,
                  );
                  const isPinned = pinnedMonth === month.month;
                  return (
                    <button
                      key={month.month}
                      type="button"
                      aria-label={monthAria}
                      aria-pressed={isPinned}
                      aria-controls="finances-report-monthly-detail"
                      title={monthAria}
                      data-testid={`finances-report-monthly-month-${month.month}`}
                      className={`flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1 rounded-md border bg-transparent p-0 pt-0.5 text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        isPinned ? "border-accent bg-accent/10" : "border-transparent"
                      }`}
                      onMouseEnter={() => setPreviewMonth(month.month)}
                      onMouseLeave={() =>
                        setPreviewMonth((current) =>
                          current === month.month ? null : current,
                        )
                      }
                      onFocus={() => setPreviewMonth(month.month)}
                      onBlur={() =>
                        setPreviewMonth((current) =>
                          current === month.month ? null : current,
                        )
                      }
                      onClick={() => {
                        setPreviewMonth(null);
                        setPinnedMonth((current) =>
                          current === month.month ? null : month.month,
                        );
                      }}
                    >
                      <span
                        className="flex h-24 w-full items-end justify-center"
                        aria-hidden="true"
                      >
                        {month.stack_total_minor > 0 ? (
                          <span
                            className="flex w-full max-w-[22px] min-w-0 flex-col-reverse overflow-hidden rounded-t-[3px]"
                            style={{ height: `${height}%` }}
                          >
                            {month.segments.map((segment) => {
                              const entry = groupEntry(segment.key);
                              const slot = entry?.color_slot ?? "slate";
                              const segmentHeight = Math.round(
                                (segment.amount_minor / month.stack_total_minor) * 100,
                              );
                              return (
                                <span
                                  key={segment.key}
                                  data-testid={`finances-report-monthly-segment-${month.month}-${segment.key}`}
                                  className={`fin-slot fin-slot-${slot} block w-full`}
                                  style={{
                                    height: `${segmentHeight}%`,
                                    minHeight: 1,
                                    background: "var(--fin-slot)",
                                  }}
                                />
                              );
                            })}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className="whitespace-nowrap text-[9px] leading-3 text-muted-foreground"
                        aria-hidden="true"
                      >
                        {index % labelStep === 0
                          ? trendMonthLabel(month.month, locale, "short")
                          : "\u00a0"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div
            id="finances-report-monthly-detail"
            aria-live="polite"
            data-testid="finances-report-monthly-detail"
            className={
              activeMonth
                ? "flex flex-col gap-1.5 rounded-control border border-accent/40 bg-accent/10 p-2.5 text-xs"
                : "text-[11px] text-muted-foreground"
            }
          >
            {activeMonth ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <strong
                    className="min-w-0 break-words"
                    data-testid="finances-report-monthly-detail-title"
                  >
                    {trendMonthLabel(activeMonth.month, locale, "long")}
                  </strong>
                  {pinnedMonth ? (
                    <button
                      type="button"
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      data-testid="finances-report-monthly-detail-close"
                      onClick={clearSelection}
                    >
                      {tr("Clear selection")}
                    </button>
                  ) : null}
                </div>
                <p className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span>{tr("Total")}</span>
                  <strong
                    className="tabular-nums text-foreground"
                    data-testid="finances-report-monthly-detail-total"
                  >
                    {money(activeMonth.total_minor)}
                  </strong>
                </p>
                {activeMonth.segments.length > 0 ? (
                  <ul role="list" className="flex flex-col gap-1">
                    {activeMonth.segments.map((segment) => {
                      const entry = groupEntry(segment.key);
                      return (
                        <li
                          key={segment.key}
                          className="flex min-w-0 items-center gap-1.5"
                          data-testid={`finances-report-monthly-detail-segment-${segment.key}`}
                        >
                          <CategoryIcon
                            icon={entry?.icon ?? "shapes"}
                            colorSlot={entry?.color_slot ?? "slate"}
                            size={18}
                            iconSize={10}
                          />
                          <span className="min-w-0 flex-1 break-words">
                            {groupName(segment.key)}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {money(segment.amount_minor)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </>
            ) : (
              <p>{tr("Tap a month to see its amount.")}</p>
            )}
          </div>
          <ul
            role="list"
            className="flex flex-wrap gap-x-3 gap-y-1.5 border-t border-border pt-2"
            data-testid="finances-report-monthly-legend"
          >
            {series.groups.map((group) => {
              const entry = groupEntry(group.key);
              return (
                <li
                  key={group.key}
                  className="inline-flex min-w-0 items-center gap-1.5 text-[11px]"
                >
                  <CategoryIcon
                    icon={entry?.icon ?? "shapes"}
                    colorSlot={entry?.color_slot ?? "slate"}
                    size={18}
                    iconSize={10}
                  />
                  <span className="break-words">{groupName(group.key)}</span>
                </li>
              );
            })}
          </ul>
          <details className="text-xs">
            <summary className="flex min-h-8 cursor-pointer items-center font-semibold text-accent">
              {tr("View monthly data")}
            </summary>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">{tr("Monthly trend")}</caption>
                <thead className="text-[10px] uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-1.5">
                      {tr("Month")}
                    </th>
                    <th scope="col" className="px-2 py-1.5 text-right">
                      {tr("Total")}
                    </th>
                    {series.groups.map((group) => (
                      <th key={group.key} scope="col" className="px-2 py-1.5 text-right">
                        {groupName(group.key)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {series.months.map((month) => (
                    <tr
                      key={month.month}
                      className="border-t border-border"
                      data-testid={`finances-report-monthly-row-${month.month}`}
                    >
                      <th scope="row" className="px-2 py-1.5 font-semibold whitespace-nowrap">
                        {trendMonthLabel(month.month, locale, "long")}
                      </th>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {money(month.total_minor)}
                      </td>
                      {series.groups.map((group) => {
                        const segment = month.segments.find(
                          (entry) => entry.key === group.key,
                        );
                        return (
                          <td
                            key={group.key}
                            className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap"
                          >
                            {segment ? money(segment.amount_minor) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function FilterChip({
  label,
  messages,
  onRemove,
}: {
  label: string;
  messages: TranslationMap;
  onRemove: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
      <span>{label}</span>
      <button
        type="button"
        aria-label={tr("Remove {label}", { label })}
        className="cursor-pointer rounded-full px-0.5 leading-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onClick={onRemove}
      >
        <span aria-hidden="true">×</span>
      </button>
    </span>
  );
}

function FilterSelect({
  id,
  label,
  value,
  options,
  messages,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  options: readonly string[];
  messages: TranslationMap;
  onChange: (value: string | null) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <FormField id={id} label={label}>
      <Select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
      >
        <option value="">{tr("All")}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {filterValueLabel(option, tr)}
          </option>
        ))}
      </Select>
    </FormField>
  );
}

const linkClass =
  "font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const actionLinkClass =
  "inline-flex min-h-11 items-center rounded-control border border-border bg-muted px-3 text-xs font-semibold text-foreground hover:bg-muted/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const cardClass = "flex flex-col gap-3 rounded-card border border-border bg-surface p-4";

function SummaryCard({
  testId,
  label,
  amount,
  hint,
}: {
  testId: string;
  label: string;
  amount: string;
  hint?: string;
}) {
  return (
    <article data-testid={testId} className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3">
      <h2 className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</h2>
      <p className="font-mono text-base font-bold tabular-nums">{amount}</p>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </article>
  );
}

/**
 * The report screen (spec §6.7, §10.1, task 10): a compact Filters button
 * opening a modal, removable filter chips, the consumption total with the
 * separate blocks made transparent, spending by category with drill-down to
 * its leaf subcategories and back navigation, spending by envelope, yearly
 * cost per envelope, beneficiary, work, banca, internal, income and CSV export.
 */
// The screen renders every report section plus the filter modal and chips.
// eslint-disable-next-line complexity
export function FinancesReportScreen({
  report,
  filters,
  period,
  year,
  detail,
  detailParentTotalMinor = null,
  catalogue,
  envelopes,
  exportHref,
  defaultCurrency,
  messages,
  locale,
  budgetAccounts = [],
  budgetAccountId = null,
  budgetMonth = "",
  budgets = null,
  accountId = null,
  bankAccountId = null,
}: FinancesReportScreenInjection) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const filtersRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<FinancesReportFilters>(() => ({
    ...filters,
    categories: [...filters.categories],
  }));
  const currency = report.currencies[0] ?? defaultCurrency;
  const money = (amountMinor: number) => formatMoney(amountMinor, currency, locale);
  const share = (amountMinor: number, totalMinor: number) =>
    formatReportPercent(reportSharePercent(amountMinor, totalMinor), locale);

  function navigate(nextFilters: FinancesReportFilters, nextDetail: string | null) {
    if (typeof window === "undefined") return;
    window.location.assign(
      reportQueryString(nextFilters, {
        year,
        detail: nextDetail,
        accountId,
        bankAccountId,
      }),
    );
  }

  function openFilters() {
    setDraft({
      ...filters,
      categories: expandCategories(filters.categories, catalogue),
    });
    filtersRef.current?.showModal();
  }

  function closeFilters() {
    filtersRef.current?.close();
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = cleanReportFilters(draft);
    filtersRef.current?.close();
    navigate(next, null);
  }

  function clearFilters() {
    const next = emptyReportFilters();
    setDraft(next);
    filtersRef.current?.close();
    navigate(next, null);
  }

  function removeFilter(patch: Partial<FinancesReportFilters>) {
    const next = cleanReportFilters({ ...filters, ...patch });
    const nextDetail = detail && next.categories.includes(detail) ? detail : null;
    navigate(next, nextDetail);
  }

  function toggleCategory(key: string) {
    setDraft((current) => ({
      ...current,
      categories: current.categories.includes(key)
        ? current.categories.filter((entry) => entry !== key)
        : [...current.categories, key],
    }));
  }

  function toggleGroup(keys: string[]) {
    setDraft((current) => {
      const allSelected = keys.every((key) => current.categories.includes(key));
      if (allSelected) {
        return { ...current, categories: current.categories.filter((key) => !keys.includes(key)) };
      }
      return { ...current, categories: [...new Set([...current.categories, ...keys])] };
    });
  }

  function selectAll() {
    setDraft((current) => ({
      ...current,
      categories:
        current.categories.length === catalogue.leaves.length
          ? []
          : catalogue.leaves.map((leaf) => leaf.key),
    }));
  }

  const envelopeName = (id: string) => envelopes.find((entry) => entry.id === id)?.name ?? null;
  const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (filters.from) {
    chips.push({
      key: "from",
      label: tr("From {date}", { date: formatCalendarDate(filters.from, locale) }),
      onRemove: () => removeFilter({ from: null }),
    });
  }
  if (filters.to) {
    chips.push({
      key: "to",
      label: tr("To {date}", { date: formatCalendarDate(filters.to, locale) }),
      onRemove: () => removeFilter({ to: null }),
    });
  }
  for (const key of filters.categories) {
    chips.push({
      key: `category:${key}`,
      label: categoryFilterLabel(key, catalogue, tr),
      onRemove: () =>
        removeFilter({ categories: filters.categories.filter((entry) => entry !== key) }),
    });
  }
  const attributeFilters: Array<{
    field: "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable";
    label: string;
  }> = [
    { field: "nature", label: tr("Nature") },
    { field: "recurring", label: tr("Recurring") },
    { field: "cost_type", label: tr("Cost type") },
    { field: "beneficiary", label: tr("Beneficiary") },
    { field: "reimbursable", label: tr("Reimbursable") },
  ];
  for (const { field, label } of attributeFilters) {
    const value = filters[field];
    if (value) {
      chips.push({
        key: field,
        label: `${label}: ${filterValueLabel(value, tr)}`,
        onRemove: () => removeFilter({ [field]: null }),
      });
    }
  }
  if (filters.concept) {
    chips.push({
      key: "concept",
      label: `${tr("Concept")}: ${filters.concept}`,
      onRemove: () => removeFilter({ concept: null }),
    });
  }
  if (filters.envelope) {
    chips.push({
      key: "envelope",
      label:
        filters.envelope === "none"
          ? tr("No envelope")
          : tr("Envelope: {name}", {
              name: envelopeName(filters.envelope) ?? filters.envelope,
            }),
      onRemove: () => removeFilter({ envelope: null }),
    });
  }

  const detailGroup = detail
    ? catalogue.groups.find((group) => group.key === detail) ?? null
    : null;
  const detailLeaf = detail
    ? catalogue.leaves.find((leaf) => leaf.key === detail) ?? null
    : null;
  const detailLeafGroup = detailLeaf
    ? catalogue.groups.find((group) => group.key === detailLeaf.group_key) ?? null
    : null;
  const detailReport = detailGroup
    ? report.category_groups.find((group) => group.key === detailGroup.key)
    : undefined;
  const detailLeaves = detailGroup
    ? byMagnitude(
        catalogue.leaves
          .filter((leaf) => leaf.group_key === detailGroup.key)
          .map((leaf) => {
            const total = detailReport?.leaves.find((entry) => entry.category_key === leaf.key);
            return {
              key: leaf.key,
              label: leaf.label,
              amount_minor: total?.amount_minor ?? 0,
            };
          }),
        (leaf) => leaf.label,
      )
    : [];
  const detailTotal = detailReport?.amount_minor ?? report.personal_total_minor;
  const detailLeafRow = detailLeaf
    ? report.category_groups
        .find((group) => group.key === detailLeaf.group_key)
        ?.leaves.find((entry) => entry.category_key === detailLeaf.key)
    : undefined;
  const detailLeafAmount = detailLeaf
    ? detailLeafRow?.amount_minor ?? report.personal_total_minor
    : 0;
  const detailLeafParentTotal =
    detailParentTotalMinor ??
    (detailLeaf
      ? report.category_groups.find((group) => group.key === detailLeaf.group_key)?.amount_minor ??
        report.personal_total_minor
      : 0);
  const detailLeafCount = detailLeafRow?.movement_count ?? 0;
  const trendLeafOverride = detailLeaf
    ? {
        key: detailLeaf.key,
        label: detailLeaf.label,
        groupKey: detailLeaf.group_key,
        icon: financesCategoryLookup(detailLeaf.key, catalogue)?.leaf.icon ?? "shapes",
        colorSlot: detailLeafGroup?.color_slot ?? "slate",
      }
    : null;
  const sortedCategoryGroups = byMagnitude(
    report.category_groups,
    (group) => group.label ?? group.key,
  );
  const attributeSections = [
    {
      kind: "cost-type",
      label: tr("Cost type"),
      title: tr("Spending by cost type"),
      rows: byMagnitude(report.by_cost_type ?? [], (row) => filterValueLabel(row.key, tr)),
    },
    {
      kind: "nature",
      label: tr("Nature"),
      title: tr("Spending by nature"),
      rows: byMagnitude(report.by_nature ?? [], (row) => filterValueLabel(row.key, tr)),
    },
    {
      kind: "recurring",
      label: tr("Recurring"),
      title: tr("Spending by recurrence"),
      rows: byMagnitude(report.by_recurring ?? [], (row) => filterValueLabel(row.key, tr)),
    },
    {
      kind: "reimbursable",
      label: tr("Reimbursable"),
      title: tr("Spending by reimbursable"),
      rows: byMagnitude(report.by_reimbursable ?? [], (row) => filterValueLabel(row.key, tr)),
    },
  ];

  const detailHref = (group: ReportCategoryGroup) =>
    reportQueryString(cleanReportFilters({ ...filters, categories: [group.key] }), {
      year,
      detail: group.key,
      accountId,
      bankAccountId,
    });
  const leafDetailHref = (leafKey: string) =>
    reportQueryString(cleanReportFilters({ ...filters, categories: [leafKey] }), {
      year,
      detail: leafKey,
      accountId,
      bankAccountId,
    });
  const leafBackHref =
    detailLeaf && detailLeafGroup
      ? reportQueryString(
          cleanReportFilters({ ...filters, categories: [detailLeafGroup.key] }),
          {
            year,
            detail: detailLeafGroup.key,
            accountId,
            bankAccountId,
          },
        )
      : null;
  const backHref = detail
    ? reportQueryString(
        cleanReportFilters({
          ...filters,
          categories: filters.categories.filter((key) => key !== detail),
        }),
        { year, detail: null, accountId, bankAccountId },
      )
    : reportQueryString(filters, { year, accountId, bankAccountId });
  const refundTotal =
    report.income.by_category.find((entry) => entry.category_key === "income.refund")?.amount_minor ??
    0;
  const domains = catalogue.attribute_domains;
  const summaryAccountId = budgetAccountId ?? accountId ?? budgetAccounts[0]?.id ?? null;
  const budgetLinkParams = new URLSearchParams();
  if (summaryAccountId) budgetLinkParams.set("account", summaryAccountId);
  if (bankAccountId) budgetLinkParams.set("bank_account", bankAccountId);
  if (budgetMonth) budgetLinkParams.set("budget_month", budgetMonth);
  const budgetsHref = `/panel/finances/budgets${
    budgetLinkParams.size > 0 ? `?${budgetLinkParams.toString()}` : ""
  }`;
  const returnLinkClass =
    "inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const leafDetailSection =
    detailLeaf && detailLeafGroup ? (
      <section
        aria-labelledby="finances-report-leaf-title"
        className={cardClass}
        data-testid="finances-report-leaf-detail"
      >
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <CategoryIcon
              icon={financesCategoryLookup(detailLeaf.key, catalogue)?.leaf.icon}
              colorSlot={detailLeafGroup.color_slot}
              size={32}
              iconSize={18}
              testId={`finances-report-leaf-detail-icon-${detailLeaf.key}`}
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 id="finances-report-leaf-title" className="text-sm font-bold break-words">
                {detailLeaf.label}
              </h2>
              <p
                className="text-xs text-muted-foreground"
                data-testid="finances-report-leaf-group"
              >
                {tr("Category")}: {detailLeafGroup.label}
              </p>
            </div>
          </div>
          {leafBackHref ? (
            <a
              href={leafBackHref}
              data-testid="finances-report-back"
              className={returnLinkClass}
            >
              {tr("Back to {category}", { category: detailLeafGroup.label })}
            </a>
          ) : null}
        </header>
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">{tr("Total")}</dt>
            <dd
              className="font-mono font-semibold tabular-nums"
              data-testid="finances-report-leaf-total"
            >
              {money(detailLeafAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{tr("Share")}</dt>
            <dd
              className="flex flex-col items-start gap-1 font-mono font-semibold tabular-nums"
              data-testid="finances-report-leaf-share"
            >
              <span>{share(detailLeafAmount, detailLeafParentTotal)}</span>
              <ShareBar
                amount={detailLeafAmount}
                total={detailLeafParentTotal}
                testId={`finances-report-leaf-detail-bar-${detailLeaf.key}`}
              />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{tr("Movements")}</dt>
            <dd
              className="font-semibold"
              data-testid="finances-report-leaf-count"
            >
              {tr("{count} movements", { count: detailLeafCount })}
            </dd>
          </div>
        </dl>
      </section>
    ) : null;

  return (
    <section aria-labelledby="finances-report-title" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="finances-report-title" className="text-base font-bold">
            {tr("Report")}
          </h1>
          <p className="text-xs text-muted-foreground">
            {tr("Personal spending for the period, excluding internal transfers, work, savings and income.")}
          </p>
          <p className="text-xs text-muted-foreground" data-testid="finances-report-period">
            {tr("Period")}: {formatCalendarDate(period.from, locale)} →{" "}
            {formatCalendarDate(period.to, locale)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportHref}
            download
            data-testid="finances-report-export"
            className={actionLinkClass}
          >
            {tr("Export CSV")}
          </a>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            data-testid="finances-report-open-filters"
            onClick={openFilters}
          >
            {tr("Filters")}
          </Button>
        </div>
      </header>

      {hasReportFilters(filters) ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="finances-report-filter-chips">
          {chips.map((chip) => (
            <FilterChip
              key={chip.key}
              label={chip.label}
              messages={messages}
              onRemove={chip.onRemove}
            />
          ))}
        </div>
      ) : null}

      {leafDetailSection}

      <div
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        data-testid="finances-report-summary"
      >
        <SummaryCard
          testId="finances-report-total-personal"
          label={tr("Personal spending")}
          amount={money(report.personal_total_minor)}
          hint={tr("Excludes internal transfers, work, savings and income.")}
        />
        <SummaryCard
          testId="finances-report-total-income"
          label={groupLabel("income", catalogue, tr)}
          amount={money(report.income.total_minor)}
        />
        <SummaryCard
          testId="finances-report-total-work"
          label={groupLabel("trabajo", catalogue, tr)}
          amount={money(report.work.total_minor)}
        />
        <SummaryCard
          testId="finances-report-total-banca"
          label={groupLabel("banca", catalogue, tr)}
          amount={money(report.banca.total_minor)}
        />
        <SummaryCard
          testId="finances-report-total-internal"
          label={groupLabel("internal", catalogue, tr)}
          amount={money(report.internal.total_minor)}
        />
      </div>

      {budgetAccounts.length > 0 && budgetMonth ? (
        <FinancesBudgetsSummary
          budgets={budgets}
          catalogue={catalogue}
          locale={locale}
          messages={messages}
          href={budgetsHref}
        />
      ) : null}

      <MonthlyTrendSection
        report={report}
        catalogue={catalogue}
        tr={tr}
        locale={locale}
        money={money}
        leafOverride={trendLeafOverride}
      />

      {detailLeaf ? null : detailGroup ? (
        <section aria-labelledby="finances-report-detail-title" className={cardClass}>
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              <CategoryIcon
                icon={detailGroup.icon}
                colorSlot={detailGroup.color_slot}
                size={32}
                iconSize={18}
                testId={`finances-report-detail-icon-${detailGroup.key}`}
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 id="finances-report-detail-title" className="text-sm font-bold break-words">
                  {tr("Category detail: {category}", { category: detailGroup.label })}
                </h2>
                <p className="text-xs text-muted-foreground">{tr("Subcategories")}</p>
              </div>
            </div>
            <a href={backHref} data-testid="finances-report-back" className={returnLinkClass}>
              {tr("Back to report")}
            </a>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-left text-xs">
              <caption className="sr-only">{tr("Subcategories")}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
                </tr>
              </thead>
              <tbody>
                {detailLeaves.map((leaf) => (
                  <tr
                    key={leaf.key}
                    data-testid={`finances-report-leaf-${leaf.key}`}
                    className="border-t border-border"
                  >
                    <td className="px-2 py-2 font-semibold">
                      <FinancesDrillLink
                        href={leafDetailHref(leaf.key)}
                        testId={`finances-report-leaf-link-${leaf.key}`}
                        className={`${linkClass} inline-flex min-w-0 min-h-11 flex-wrap items-center gap-1.5`}
                        ariaLabel={`${leaf.label}, ${money(leaf.amount_minor)}, ${share(
                          leaf.amount_minor,
                          detailTotal,
                        )}`}
                      >
                        <CategoryIcon
                          icon={financesCategoryLookup(leaf.key, catalogue)?.leaf.icon}
                          colorSlot={detailGroup.color_slot}
                          size={22}
                          iconSize={13}
                          testId={`finances-report-leaf-icon-${leaf.key}`}
                        />
                        <span>{leaf.label}</span>
                      </FinancesDrillLink>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(leaf.amount_minor)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="inline-flex flex-col items-end gap-1">
                        <span>{share(leaf.amount_minor, detailTotal)}</span>
                        <ShareBar
                          amount={leaf.amount_minor}
                          total={detailTotal}
                          testId={`finances-report-leaf-bar-${leaf.key}`}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section aria-labelledby="finances-report-categories-title" className={cardClass}>
          <h2 id="finances-report-categories-title" className="text-sm font-bold">
            {tr("Spending by category")}
          </h2>
          {report.category_groups.length === 0 ? (
            <p role="status" className="text-xs text-muted-foreground">
              {tr("No spending in this period.")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[22rem] text-left text-xs">
                <caption className="sr-only">{tr("Spending by category")}</caption>
                <thead className="text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                    <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                    <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedCategoryGroups.map((group) => (
                    <tr
                      key={group.key}
                      data-testid={`finances-report-category-row-${group.key}`}
                      className="border-t border-border"
                    >
                      <td className="px-2 py-2">
                        <a
                          href={detailHref(group)}
                          data-testid={`finances-report-category-${group.key}`}
                          className={`${linkClass} inline-flex min-w-0 flex-wrap items-center gap-1.5`}
                        >
                          {(() => {
                            const entry = financesGroupLookup(group.key, catalogue);
                            return entry ? (
                              <CategoryIcon
                                icon={entry.icon}
                                colorSlot={entry.color_slot}
                                size={22}
                                iconSize={13}
                                testId={`finances-report-category-icon-${entry.key}`}
                              />
                            ) : null;
                          })()}
                          <span>{group.label ?? group.key}</span>
                        </a>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {money(group.amount_minor)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="inline-flex flex-col items-end gap-1">
                          <span>{share(group.amount_minor, report.personal_total_minor)}</span>
                          <ShareBar
                            amount={group.amount_minor}
                            total={report.personal_total_minor}
                            testId={`finances-report-category-bar-${group.key}`}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="finances-report-envelopes-title" className={cardClass}>
        <h2 id="finances-report-envelopes-title" className="text-sm font-bold">
          {tr("Spending by envelope")}
        </h2>
        <p className="text-xs text-muted-foreground" data-testid="finances-report-envelope-hint">
          {tr("Envelopes are optional budget pots for a goal (holidays, Christmas). Assign a movement to one during review or with a rule; the report groups spending and yearly cost by envelope.")}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[22rem] text-left text-xs">
            <caption className="sr-only">{tr("Spending by envelope")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Envelope")}</th>
                <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
              </tr>
            </thead>
            <tbody>
              {report.envelopes.map((entry) => (
                <tr
                  key={entry.key ?? "none"}
                  data-testid={`finances-report-envelope-${entry.key ?? "none"}`}
                  className="border-t border-border"
                >
                  <td className="px-2 py-2 font-semibold">
                    {entry.key === null ? tr("No envelope") : entry.label ?? entry.key}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {money(entry.amount_minor)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {share(entry.amount_minor, report.personal_total_minor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="finances-report-yearly-title" className={cardClass}>
        <h2 id="finances-report-yearly-title" className="text-sm font-bold">
          {tr("Yearly cost per envelope")} · {year}
        </h2>
        <div className="overflow-x-auto">
          <table
            className="w-full min-w-[56rem] border-collapse text-left text-xs"
            data-testid="finances-report-yearly"
          >
            <caption className="sr-only">{tr("Yearly cost per envelope")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="sticky left-0 bg-surface px-2 py-2">
                  {tr("Envelope")}
                </th>
                {Array.from({ length: 12 }, (_, index) => (
                  <th key={index} scope="col" className="px-2 py-2 text-right whitespace-nowrap">
                    {monthShortLabel(locale, index)}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2 text-right">{tr("Total")}</th>
              </tr>
            </thead>
            <tbody>
              {report.yearly.envelopes.map((entry) => (
                <tr
                  key={entry.key ?? "none"}
                  data-testid={`finances-report-yearly-${entry.key ?? "none"}`}
                  className="border-t border-border"
                >
                  <th
                    scope="row"
                    className="sticky left-0 bg-surface px-2 py-2 text-left font-semibold"
                  >
                    {entry.key === null ? tr("No envelope") : entry.label ?? entry.key}
                  </th>
                  {entry.months.map((month) => (
                    <td
                      key={month.month}
                      className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap"
                    >
                      {month.amount_minor === 0 ? "—" : money(month.amount_minor)}
                    </td>
                  ))}
                  <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {money(entry.total_minor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="finances-report-beneficiaries-title" className={cardClass}>
        <h2 id="finances-report-beneficiaries-title" className="text-sm font-bold">
          {tr("Spending by beneficiary")}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[22rem] text-left text-xs">
            <caption className="sr-only">{tr("Spending by beneficiary")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Beneficiary")}</th>
                <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
              </tr>
            </thead>
            <tbody>
              {report.beneficiaries.map((entry) => {
                const key = entry.key ?? "";
                return (
                  <tr
                    key={key}
                    data-testid={`finances-report-beneficiary-${key}`}
                    className="border-t border-border"
                  >
                    <td className="px-2 py-2 font-semibold">{filterValueLabel(key, tr)}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(entry.amount_minor)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {share(entry.amount_minor, report.personal_total_minor)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {attributeSections.map((section) => (
        <section
          key={section.kind}
          aria-labelledby={`finances-report-${section.kind}-title`}
          className={cardClass}
          data-testid={`finances-report-attributes-${section.kind}`}
        >
          <h2 id={`finances-report-${section.kind}-title`} className="text-sm font-bold">
            {section.title}
          </h2>
          {section.rows.length === 0 ? (
            <p role="status" className="text-xs text-muted-foreground">
              {tr("No spending in this period.")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[22rem] text-left text-xs">
                <caption className="sr-only">{section.title}</caption>
                <thead className="text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-2">{section.label}</th>
                    <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                    <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((entry) => (
                    <tr
                      key={entry.key}
                      data-testid={`finances-report-attribute-${section.kind}-${entry.key}`}
                      className="border-t border-border"
                    >
                      <td className="px-2 py-2 font-semibold">
                        {filterValueLabel(entry.key, tr)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {money(entry.amount_minor)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="inline-flex flex-col items-end gap-1">
                          <span>{share(entry.amount_minor, report.personal_total_minor)}</span>
                          <ShareBar
                            amount={entry.amount_minor}
                            total={report.personal_total_minor}
                            testId={`finances-report-attribute-bar-${section.kind}-${entry.key}`}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}

      <section aria-labelledby="finances-report-work-title" className={cardClass} data-testid="finances-report-work">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="finances-report-work-title" className="text-sm font-bold">
            {groupLabel("trabajo", catalogue, tr)}
          </h2>
          <span className="font-mono text-xs tabular-nums">
            {tr("Total: {amount}", { amount: money(report.work.total_minor) })}
          </span>
        </header>
        <h3 className="text-xs font-semibold">{tr("By category")}</h3>
        {report.work.by_category.length === 0 ? (
          <p role="status" className="text-xs text-muted-foreground">
            {tr("No spending in this period.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-left text-xs">
              <caption className="sr-only">{tr("By category")}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
                </tr>
              </thead>
              <tbody>
                {report.work.by_category.map((entry) => (
                  <tr
                    key={entry.category_key}
                    data-testid={`finances-report-work-category-${entry.category_key}`}
                    className="border-t border-border"
                  >
                    <td className="px-2 py-2 font-semibold">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {(() => {
                          const selected = financesCategoryLookup(entry.category_key, catalogue);
                          return selected ? (
                            <CategoryIcon
                              icon={selected.leaf.icon}
                              colorSlot={selected.group.color_slot}
                              size={22}
                              iconSize={13}
                            />
                          ) : null;
                        })()}
                        <span>{entry.label ?? entry.category_key}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(entry.amount_minor)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {share(entry.amount_minor, report.work.total_minor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <h3 className="text-xs font-semibold">{tr("By reimbursable")}</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[18rem] text-left text-xs">
            <caption className="sr-only">{tr("By reimbursable")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Reimbursable")}</th>
                <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
              </tr>
            </thead>
            <tbody>
              {report.work.by_reimbursable.map((entry) => (
                <tr
                  key={entry.reimbursable}
                  data-testid={`finances-report-work-reimbursable-${entry.reimbursable}`}
                  className="border-t border-border"
                >
                  <td className="px-2 py-2 font-semibold">{filterValueLabel(entry.reimbursable, tr)}</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {money(entry.amount_minor)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {share(entry.amount_minor, report.work.total_minor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground" data-testid="finances-report-work-refunds">
          {leafLabel("income.refund", catalogue, tr)}: {money(refundTotal)}
        </p>
      </section>

      <section aria-labelledby="finances-report-banca-title" className={cardClass} data-testid="finances-report-banca">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="finances-report-banca-title" className="text-sm font-bold">
            {groupLabel("banca", catalogue, tr)}
          </h2>
          <span className="font-mono text-xs tabular-nums">
            {tr("Total: {amount}", { amount: money(report.banca.total_minor) })}
          </span>
        </header>
        {report.banca.by_category.length === 0 ? (
          <p role="status" className="text-xs text-muted-foreground">
            {tr("No spending in this period.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-left text-xs">
              <caption className="sr-only">{groupLabel("banca", catalogue, tr)}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Share")}</th>
                </tr>
              </thead>
              <tbody>
                {report.banca.by_category.map((entry) => (
                  <tr
                    key={entry.category_key}
                    data-testid={`finances-report-banca-category-${entry.category_key}`}
                    className="border-t border-border"
                  >
                    <td className="px-2 py-2 font-semibold">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {(() => {
                          const selected = financesCategoryLookup(entry.category_key, catalogue);
                          return selected ? (
                            <CategoryIcon
                              icon={selected.leaf.icon}
                              colorSlot={selected.group.color_slot}
                              size={22}
                              iconSize={13}
                            />
                          ) : null;
                        })()}
                        <span>{entry.label ?? entry.category_key}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(entry.amount_minor)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {share(entry.amount_minor, report.banca.total_minor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="finances-report-internal-title" className={cardClass} data-testid="finances-report-internal">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="finances-report-internal-title" className="text-sm font-bold">
            {groupLabel("internal", catalogue, tr)}
          </h2>
          <span className="font-mono text-xs tabular-nums">
            {tr("Total: {amount}", { amount: money(report.internal.total_minor) })}
          </span>
        </header>
        {report.internal.by_category.length === 0 ? (
          <p role="status" className="text-xs text-muted-foreground">
            {tr("No spending in this period.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-left text-xs">
              <caption className="sr-only">{groupLabel("internal", catalogue, tr)}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {report.internal.by_category.map((entry) => (
                  <tr
                    key={entry.category_key}
                    data-testid={`finances-report-internal-category-${entry.category_key}`}
                    className="border-t border-border"
                  >
                    <td className="px-2 py-2 font-semibold">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {(() => {
                          const selected = financesCategoryLookup(entry.category_key, catalogue);
                          return selected ? (
                            <CategoryIcon
                              icon={selected.leaf.icon}
                              colorSlot={selected.group.color_slot}
                              size={22}
                              iconSize={13}
                            />
                          ) : null;
                        })()}
                        <span>{entry.label ?? entry.category_key}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(entry.amount_minor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="finances-report-income-title" className={cardClass} data-testid="finances-report-income">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="finances-report-income-title" className="text-sm font-bold">
            {groupLabel("income", catalogue, tr)}
          </h2>
          <span className="font-mono text-xs tabular-nums">
            {tr("Total: {amount}", { amount: money(report.income.total_minor) })}
          </span>
        </header>
        {report.income.by_category.length === 0 ? (
          <p role="status" className="text-xs text-muted-foreground">
            {tr("No spending in this period.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] text-left text-xs">
              <caption className="sr-only">{groupLabel("income", catalogue, tr)}</caption>
              <thead className="text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{tr("Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {report.income.by_category.map((entry) => (
                  <tr
                    key={entry.category_key}
                    data-testid={`finances-report-income-category-${entry.category_key}`}
                    className="border-t border-border"
                  >
                    <td className="px-2 py-2 font-semibold">{entry.label ?? entry.category_key}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {money(entry.amount_minor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        ref={filtersRef}
        labelledBy="finances-report-filters-title"
        className="max-w-2xl"
        onClose={() => undefined}
      >
        <form onSubmit={applyFilters} className="flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 id="finances-report-filters-title" className="text-sm font-bold">
              {tr("Filters")}
            </h2>
            <Button type="button" variant="ghost" className="min-h-11" onClick={closeFilters}>
              {tr("Close")}
            </Button>
          </header>
          <FormField id="finances-report-filter-concept" label={tr("Concept")}>
            <input
              id="finances-report-filter-concept"
              type="search"
              data-testid="finances-report-filter-concept"
              className={inputClass}
              placeholder={tr("Search by concept")}
              value={draft.concept ?? ""}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  concept: event.target.value || null,
                }))
              }
            />
          </FormField>
          <DateRangePicker
            id="finances-report-filter-date-range"
            value={{ from: draft.from ?? "", to: draft.to ?? "" }}
            onChange={(next) =>
              setDraft((current) => ({
                ...current,
                from: next.from || null,
                to: next.to || null,
              }))
            }
            locale={locale}
            labels={{
              dateRange: tr("Date range"),
              selectDateRange: tr("Select date range"),
              clearDates: tr("Clear dates"),
              previousMonth: tr("Previous month"),
              nextMonth: tr("Next month"),
              close: tr("Close"),
            }}
            testId="finances-report-filter-date-range"
          />
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 self-start"
            data-testid="finances-report-last-12-months"
            onClick={() =>
              setDraft((current) => ({ ...current, ...lastTwelveMonthsRange() }))
            }
          >
            {tr("Last 12 months")}
          </Button>
          <fieldset className="flex flex-col gap-2 rounded-control border border-border p-3">
            <legend className="px-1 text-xs font-semibold">{tr("Categories")}</legend>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                {tr("{selected} of {total} selected", {
                  selected: draft.categories.length,
                  total: catalogue.leaves.length,
                })}
              </span>
              <Button type="button" variant="secondary" className="min-h-11" onClick={selectAll}>
                {tr("Select all")}
              </Button>
            </div>
            <div className="max-h-64 overflow-y-auto pr-1">
              {catalogue.groups.map((group) => {
                const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
                if (leaves.length === 0) return null;
                const keys = leaves.map((leaf) => leaf.key);
                const allSelected = keys.every((key) => draft.categories.includes(key));
                return (
                  <div key={group.key} className="flex flex-col gap-1 border-b border-border py-2 last:border-b-0">
                    <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={allSelected}
                        aria-label={tr("Select all {group}", { group: group.label })}
                        onChange={() => toggleGroup(keys)}
                      />
                      <CategoryIcon
                        icon={group.icon}
                        colorSlot={group.color_slot}
                        size={22}
                        iconSize={13}
                        testId={`finances-report-filter-group-icon-${group.key}`}
                      />
                      <span>{group.label}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        ({tr("Select all")})
                      </span>
                    </label>
                    <div className="grid grid-cols-1 gap-1 pl-6 sm:grid-cols-2">
                      {leaves.map((leaf) => (
                        <label key={leaf.key} className="flex min-h-11 items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={draft.categories.includes(leaf.key)}
                            onChange={() => toggleCategory(leaf.key)}
                          />
                          <CategoryIcon
                            icon={leaf.icon}
                            colorSlot={group.color_slot}
                            size={20}
                            iconSize={12}
                            testId={`finances-report-filter-leaf-icon-${leaf.key}`}
                          />
                          <span>{leaf.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FilterSelect
              id="finances-report-filter-nature"
              label={tr("Nature")}
              value={draft.nature}
              options={domains.nature}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, nature: value }))}
            />
            <FilterSelect
              id="finances-report-filter-recurring"
              label={tr("Recurring")}
              value={draft.recurring}
              options={domains.recurring}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, recurring: value }))}
            />
            <FilterSelect
              id="finances-report-filter-cost-type"
              label={tr("Cost type")}
              value={draft.cost_type}
              options={domains.cost_type}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, cost_type: value }))}
            />
            <FilterSelect
              id="finances-report-filter-beneficiary"
              label={tr("Beneficiary")}
              value={draft.beneficiary}
              options={domains.beneficiary}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, beneficiary: value }))}
            />
            <FilterSelect
              id="finances-report-filter-reimbursable"
              label={tr("Reimbursable")}
              value={draft.reimbursable}
              options={domains.reimbursable}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, reimbursable: value }))}
            />
            <FormField id="finances-report-filter-envelope" label={tr("Envelope")}>
              <Select
                id="finances-report-filter-envelope"
                value={draft.envelope ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, envelope: event.target.value || null }))
                }
              >
                <option value="">{tr("All")}</option>
                <option value="none">{tr("No envelope")}</option>
                {envelopes.map((envelope) => (
                  <option key={envelope.id} value={envelope.id}>
                    {envelope.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <DialogActions>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={clearFilters}
            >
              {tr("Clear filters")}
            </Button>
            <Button type="submit" className="min-h-11" data-testid="finances-report-apply-filters">
              {tr("Apply filters")}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </section>
  );
}
