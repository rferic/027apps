"use client";

import { useState } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { AccountReport } from "@027apps/finances/report.js";
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesGroupLookup } from "@/lib/finances-category";
import { formatMoney } from "@/lib/app/format";
import type { FinancesReportLabels } from "@/lib/app/finances-labels";
import {
  financesAxisTicks,
  financesMonthlyTrendSeries,
  formatCompactMoney,
} from "@/lib/app/finances-report";

function monthLabel(month: string, locale: Locale, style: "short" | "long"): string {
  const match = /^(\d{4})-(\d{2})/.exec(month);
  if (!match) return month;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  try {
    return new Intl.DateTimeFormat(locale, {
      month: style === "long" ? "long" : "short",
      ...(style === "long" ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, monthIndex, 1)));
  } catch {
    return month;
  }
}

function yearMonthLabels(year: number, locale: Locale, style: "narrow" | "long"): string[] {
  return Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(locale, {
      month: style,
      ...(style === "long" ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, index, 1))),
  );
}

/** Interactive stacked monthly bars with a y-axis, gridlines and a detail card. */
export function MonthlyTrendChart({
  report,
  catalogue,
  labels,
  locale,
  leafOverride = null,
}: {
  report: AccountReport;
  catalogue: LocalizedCatalogue;
  labels: FinancesReportLabels;
  locale: Locale;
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
  const groupName = (key: string): string =>
    leafOverride && key === leafOverride.groupKey
      ? leafOverride.label
      : (financesGroupLookup(key, catalogue)?.label ?? key);
  const labelStep =
    series.months.length > 12 ? Math.ceil(series.months.length / 12) : 1;
  const [pinned, setPinned] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const activeKey = preview ?? pinned;
  const activeMonth = series.months.find((month) => month.month === activeKey) ?? null;
  const ticks = financesAxisTicks(series.max_stack_minor);
  const topTick = Math.max(1, ticks[ticks.length - 1] ?? 1);

  function clear() {
    setPinned(null);
    setPreview(null);
  }

  return (
    <>
      <div className="app-fin-trend-chart">
        <div
          className="app-fin-trend-axis"
          role="img"
          aria-label={`${labels.amountAxis}: ${formatCompactMoney(topTick, report.currency, locale)}`}
          data-testid="finances-report-monthly-axis"
        >
          {ticks.map((tick, index) => (
            <span
              key={tick}
              className="app-fin-trend-tick"
              style={{ bottom: `${(tick / topTick) * 100}%` }}
              data-testid={`finances-report-monthly-axis-${index}`}
            >
              {formatCompactMoney(tick, report.currency, locale)}
            </span>
          ))}
        </div>
        <div className="app-fin-trend-plot">
          <div className="app-fin-trend-gridlines" aria-hidden="true">
            {ticks.map((tick) => (
              <span
                key={tick}
                className="app-fin-trend-gridline"
                style={{ bottom: `${(tick / topTick) * 100}%` }}
              />
            ))}
          </div>
          <div
            className="app-fin-trend-months"
            role="group"
            aria-label={labels.monthlyTrend}
            onKeyDown={(event) => {
              if (event.key === "Escape") clear();
            }}
          >
            {series.months.map((month, index) => {
              const longMonth = monthLabel(month.month, locale, "long");
              const segmentsText = month.segments
                .map(
                  (segment) =>
                    `${groupName(segment.key)} ${formatMoney(segment.amount_minor, report.currency, locale)}`,
                )
                .join(", ");
              const monthAria = `${longMonth}: ${formatMoney(month.total_minor, report.currency, locale)}${segmentsText ? ` — ${segmentsText}` : ""}`;
              const height = Math.round(
                (month.stack_total_minor / series.max_stack_minor) * 100,
              );
              const isPinned = pinned === month.month;
              return (
                <button
                  key={month.month}
                  type="button"
                  className={
                    isPinned
                      ? "app-fin-trend-month app-fin-trend-month-selected"
                      : "app-fin-trend-month"
                  }
                  data-testid={`finances-report-monthly-month-${month.month}`}
                  aria-label={monthAria}
                  aria-pressed={isPinned}
                  aria-controls="finances-report-monthly-detail"
                  title={monthAria}
                  onMouseEnter={() => setPreview(month.month)}
                  onMouseLeave={() =>
                    setPreview((current) => (current === month.month ? null : current))
                  }
                  onFocus={() => setPreview(month.month)}
                  onBlur={() =>
                    setPreview((current) => (current === month.month ? null : current))
                  }
                  onClick={() => {
                    setPreview(null);
                    setPinned((current) => (current === month.month ? null : month.month));
                  }}
                >
                  <span className="app-fin-trend-track" aria-hidden="true">
                    {month.stack_total_minor > 0 ? (
                      <span
                        className="app-fin-trend-stack"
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
                              className={`app-fin-trend-seg fin-slot fin-slot-${slot}`}
                              data-testid={`finances-report-monthly-segment-${month.month}-${segment.key}`}
                              style={{ height: `${segmentHeight}%` }}
                            />
                          );
                        })}
                      </span>
                    ) : null}
                  </span>
                  <span className="app-fin-trend-label" aria-hidden="true">
                    {index % labelStep === 0
                      ? monthLabel(month.month, locale, "short")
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
        className={
          activeMonth ? "app-fin-trend-detail app-fin-trend-detail-active" : "app-fin-trend-detail"
        }
        aria-live="polite"
        data-testid="finances-report-monthly-detail"
      >
        {activeMonth ? (
          <>
            <div className="app-fin-trend-detail-head">
              <strong data-testid="finances-report-monthly-detail-title">
                {monthLabel(activeMonth.month, locale, "long")}
              </strong>
              {pinned ? (
                <button
                  type="button"
                  className="app-fin-trend-detail-close"
                  data-testid="finances-report-monthly-detail-close"
                  onClick={clear}
                >
                  {labels.clearSelection}
                </button>
              ) : null}
            </div>
            <p className="app-fin-trend-detail-total">
              <span>{labels.total}</span>
              <strong data-testid="finances-report-monthly-detail-total">
                {formatMoney(activeMonth.total_minor, report.currency, locale)}
              </strong>
            </p>
            {activeMonth.segments.length > 0 ? (
              <ul role="list" className="app-fin-trend-detail-list">
                {activeMonth.segments.map((segment) => {
                  const entry = groupEntry(segment.key);
                  return (
                    <li
                      key={segment.key}
                      className="app-fin-trend-detail-item"
                      data-testid={`finances-report-monthly-detail-segment-${segment.key}`}
                    >
                      <CategoryIcon
                        icon={entry?.icon ?? "shapes"}
                        colorSlot={entry?.color_slot ?? "slate"}
                        size={18}
                        iconSize={10}
                      />
                      <span className="app-fin-trend-detail-name">
                        {groupName(segment.key)}
                      </span>
                      <span className="app-fin-trend-detail-value">
                        {formatMoney(segment.amount_minor, report.currency, locale)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="app-fin-trend-hint">{labels.monthTapHint}</p>
        )}
      </div>
    </>
  );
}

function YearlyMonthBar({
  index,
  amount,
  max,
  ariaLabel,
  shortLabel,
  detailId,
  testId,
  pinnedIndex,
  setPinned,
  setPreview,
}: {
  index: number;
  amount: number;
  max: number;
  ariaLabel: string;
  shortLabel: string;
  detailId: string;
  testId: string;
  pinnedIndex: number | null;
  setPinned: (update: (current: number | null) => number | null) => void;
  setPreview: (update: (current: number | null) => number | null) => void;
}) {
  const isPinned = pinnedIndex === index;
  const height = amount === 0 ? 0 : Math.max(4, Math.round((Math.abs(amount) / max) * 100));
  return (
    <button
      type="button"
      className={
        isPinned ? "app-fin-year-col app-fin-year-col-selected" : "app-fin-year-col"
      }
      data-testid={testId}
      aria-label={ariaLabel}
      aria-pressed={isPinned}
      aria-controls={detailId}
      title={ariaLabel}
      onMouseEnter={() => setPreview(() => index)}
      onMouseLeave={() => setPreview((current) => (current === index ? null : current))}
      onFocus={() => setPreview(() => index)}
      onBlur={() => setPreview((current) => (current === index ? null : current))}
      onClick={() => {
        setPreview(() => null);
        setPinned((current) => (current === index ? null : index));
      }}
    >
      <span className="app-fin-year-track" aria-hidden="true">
        <span className="app-fin-year-fill" style={{ height: `${height}%` }} />
      </span>
      <span className="app-fin-year-label" aria-hidden="true">
        {shortLabel}
      </span>
    </button>
  );
}

function YearlyDetail({
  activeIndex,
  row,
  labels,
  locale,
  currency,
  longLabels,
  detailId,
  envelopeKey,
  pinned,
  onClear,
}: {
  activeIndex: number | null;
  row: AccountReport["yearly_envelopes"][number];
  labels: FinancesReportLabels;
  locale: Locale;
  currency: string;
  longLabels: string[];
  detailId: string;
  envelopeKey: string;
  pinned: number | null;
  onClear: () => void;
}) {
  const amount = activeIndex === null ? undefined : row.months[activeIndex];
  return (
    <div
      id={detailId}
      className="app-fin-year-detail"
      aria-live="polite"
      data-testid={`finances-report-yearly-selected-${envelopeKey}`}
    >
      {activeIndex !== null && amount !== undefined ? (
        <p className="app-fin-year-selected">
          <span>{longLabels[activeIndex] ?? ""}</span> ·{" "}
          <strong>{formatMoney(amount, currency, locale)}</strong>
          {pinned === activeIndex ? (
            <button
              type="button"
              className="app-fin-trend-detail-close"
              data-testid={`finances-report-yearly-clear-${envelopeKey}`}
              onClick={onClear}
            >
              {labels.clearSelection}
            </button>
          ) : null}
        </p>
      ) : (
        <p className="app-fin-year-hint">{labels.monthTapHint}</p>
      )}
    </div>
  );
}

function YearlyEnvelopeCard({
  row,
  envelopes,
  labels,
  locale,
  currency,
  shortLabels,
  longLabels,
}: {
  row: AccountReport["yearly_envelopes"][number];
  envelopes: readonly { id: string; name: string }[];
  labels: FinancesReportLabels;
  locale: Locale;
  currency: string;
  shortLabels: string[];
  longLabels: string[];
}) {
  const key = row.envelope_id ?? "none";
  const name =
    row.envelope_id === null
      ? labels.noEnvelope
      : (envelopes.find((entry) => entry.id === row.envelope_id)?.name ?? labels.noEnvelope);
  const [pinned, setPinned] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const activeIndex = preview ?? pinned;
  const max = Math.max(1, ...row.months.map((amount) => Math.abs(amount)));
  const ticks = financesAxisTicks(max);
  const topTick = Math.max(1, ticks[ticks.length - 1] ?? 1);
  const detailId = `finances-year-detail-${key}`;

  function clear() {
    setPinned(null);
    setPreview(null);
  }

  return (
    <li className="app-fin-year-card">
      <div className="app-fin-report-row-head">
        <span className="app-fin-report-name">{name}</span>
        <span className="app-fin-report-value">
          {formatMoney(row.total_minor, currency, locale)}
        </span>
      </div>
      <div className="app-fin-year-chart">
        <div
          className="app-fin-year-axis"
          role="img"
          aria-label={`${labels.amountAxis}: ${formatCompactMoney(topTick, currency, locale)}`}
          data-testid={`finances-report-yearly-axis-${key}`}
        >
          {ticks.map((tick, index) => (
            <span
              key={tick}
              className="app-fin-year-axis-label"
              style={{ bottom: `${(tick / topTick) * 100}%` }}
              data-testid={`finances-report-yearly-axis-${key}-${index}`}
            >
              {formatCompactMoney(tick, currency, locale)}
            </span>
          ))}
        </div>
        <div className="app-fin-year-plot">
          <div className="app-fin-year-gridlines" aria-hidden="true">
            {ticks.map((tick) => (
              <span
                key={tick}
                className="app-fin-year-gridline"
                style={{ bottom: `${(tick / topTick) * 100}%` }}
              />
            ))}
          </div>
          <div
            className="app-fin-year-months"
            role="group"
            aria-label={`${name}: ${formatMoney(row.total_minor, currency, locale)}`}
            onKeyDown={(event) => {
              if (event.key === "Escape") clear();
            }}
          >
            {row.months.map((amount, index) => (
              <YearlyMonthBar
                key={index}
                index={index}
                amount={amount}
                max={max}
                ariaLabel={`${longLabels[index] ?? ""}: ${formatMoney(amount, currency, locale)}`}
                shortLabel={shortLabels[index] ?? ""}
                detailId={detailId}
                testId={`finances-report-yearly-month-${key}-${index}`}
                pinnedIndex={pinned}
                setPinned={setPinned}
                setPreview={setPreview}
              />
            ))}
          </div>
        </div>
      </div>
      <YearlyDetail
        activeIndex={activeIndex}
        row={row}
        labels={labels}
        locale={locale}
        currency={currency}
        longLabels={longLabels}
        detailId={detailId}
        envelopeKey={key}
        pinned={pinned}
        onClear={clear}
      />
    </li>
  );
}

/** Interactive twelve-month envelope charts with per-envelope 0..max scale. */
export function YearlyEnvelopesList({
  report,
  envelopes,
  labels,
  locale,
}: {
  report: AccountReport;
  envelopes: readonly { id: string; name: string }[];
  labels: FinancesReportLabels;
  locale: Locale;
}) {
  if (report.yearly_envelopes.length === 0) {
    return <p className="app-fin-note">{labels.noMovements}</p>;
  }
  const shortLabels = yearMonthLabels(report.year, locale, "narrow");
  const longLabels = yearMonthLabels(report.year, locale, "long");
  return (
    <ul role="list" className="app-fin-year-list">
      {report.yearly_envelopes.map((row) => (
        <YearlyEnvelopeCard
          key={row.envelope_id ?? "none"}
          row={row}
          envelopes={envelopes}
          labels={labels}
          locale={locale}
          currency={report.currency}
          shortLabels={shortLabels}
          longLabels={longLabels}
        />
      ))}
    </ul>
  );
}
