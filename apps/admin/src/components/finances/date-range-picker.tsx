"use client";

import { useMemo, useState } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { formatCalendarDate } from "@/lib/app/format";
import {
  calendarCells,
  isInRange,
  isRangeEdge,
  monthOfIso,
  pickDateRange,
  shiftMonth,
  type DateRangeValue,
  type MonthCursor,
} from "@/lib/finances-date-range";

export interface DateRangePickerLabels {
  dateRange: string;
  selectDateRange: string;
  clearDates: string;
  previousMonth: string;
  nextMonth: string;
  close: string;
}

function CalendarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-4 w-4 shrink-0"
    >
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8h14M7 2.5v4M13 2.5v4" strokeLinecap="round" />
    </svg>
  );
}

/** Accessible calendar date-range picker used by the Finances filters. */
export function DateRangePicker({
  id,
  value,
  onChange,
  locale,
  labels,
  testId = "finances-date-range",
}: {
  id?: string;
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  locale: Locale;
  labels: DateRangePickerLabels;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const initialCursor = useMemo(
    () => monthOfIso(value.from || value.to),
    [value.from, value.to],
  );
  const [cursor, setCursor] = useState<MonthCursor>(initialCursor);

  const cells = useMemo(() => calendarCells(cursor), [cursor]);
  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(cursor.year, cursor.month, 1))),
    [cursor, locale],
  );
  const weekdays = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    return Array.from({ length: 7 }, (_, index) =>
      formatter.format(new Date(Date.UTC(2024, 0, 1 + index))),
    );
  }, [locale]);
  const hasRange = Boolean(value.from || value.to);
  const triggerText = hasRange
    ? `${value.from ? formatCalendarDate(value.from, locale) : "…"} – ${
        value.to ? formatCalendarDate(value.to, locale) : "…"
      }`
    : labels.selectDateRange;

  function choose(iso: string): void {
    const next = pickDateRange(value, iso);
    onChange(next);
    if (next.to) setOpen(false);
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted-foreground">{labels.dateRange}</span>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={`${testId}-trigger`}
        onClick={() => {
          if (!open && value.from) setCursor(monthOfIso(value.from));
          setOpen((current) => !current);
        }}
        className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-control border border-border bg-background px-2.5 text-left text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <CalendarIcon />
        <span className={hasRange ? "truncate" : "truncate text-muted-foreground"}>
          {triggerText}
        </span>
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={labels.dateRange}
          data-testid={`${testId}-calendar`}
          className="z-20 flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface p-3 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label={labels.previousMonth}
              data-testid={`${testId}-previous-month`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border text-base font-semibold text-foreground hover:bg-muted"
              onClick={() => setCursor((current) => shiftMonth(current, -1))}
            >
              ‹
            </button>
            <span className="text-xs font-semibold capitalize">{monthLabel}</span>
            <button
              type="button"
              aria-label={labels.nextMonth}
              data-testid={`${testId}-next-month`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-border text-base font-semibold text-foreground hover:bg-muted"
              onClick={() => setCursor((current) => shiftMonth(current, 1))}
            >
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] uppercase text-muted-foreground">
            {weekdays.map((weekday, index) => (
              <span key={`${weekday}-${index}`}>{weekday}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} />;
              const edge = isRangeEdge(value, day);
              const inside = isInRange(value, day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-label={formatCalendarDate(day, locale)}
                  aria-pressed={edge}
                  data-testid={`${testId}-day-${day}`}
                  onClick={() => choose(day)}
                  className={`h-10 rounded-control text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    edge
                      ? "bg-accent text-accent-foreground"
                      : inside
                        ? "bg-accent/15 text-foreground"
                        : "text-foreground hover:bg-muted"
                  }`}
                >
                  {Number(day.slice(8, 10))}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid={`${testId}-clear`}
              className="min-h-11 text-xs font-semibold text-accent hover:underline disabled:opacity-50"
              disabled={!hasRange}
              onClick={() => onChange({ from: "", to: "" })}
            >
              {labels.clearDates}
            </button>
            <button
              type="button"
              className="min-h-11 text-xs font-semibold text-muted-foreground hover:text-foreground"
              onClick={() => setOpen(false)}
            >
              {labels.close}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
