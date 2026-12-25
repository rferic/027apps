"use client";

import { useState } from "react";

/**
 * Shared editor for a document's reminder offsets (`alert_days`): the days
 * before expiry on which the linked Dates event reminds. Used by the panel and
 * PWA create/edit forms and the detail alerts switch. Offsets are unique whole
 * days 1..365, at most 10, kept sorted descending; quick presets toggle common
 * values and a numeric input adds a custom one. The current list travels in a
 * hidden `alert_days` field as a comma-separated string.
 */
export const ALERT_DAY_PRESETS = [90, 60, 30, 14, 7, 3, 1] as const;
export const MAX_ALERT_DAY = 365;
export const MAX_ALERT_DAYS = 10;

export interface AlertDaysLabels {
  legend: string;
  help: string;
  presets: string;
  inputLabel: string;
  add: string;
  removeTemplate: string;
  dayTemplate: string;
  errors: {
    range: string;
    duplicate: string;
    max: string;
  };
}

function normalize(days: readonly number[]): number[] {
  return [...new Set(days)]
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= MAX_ALERT_DAY)
    .sort((left, right) => right - left)
    .slice(0, MAX_ALERT_DAYS);
}

export function fillDays(template: string, days: number): string {
  return template.replace("{days}", String(days));
}

export function AlertDaysField({
  initial,
  labels,
  name = "alert_days",
}: {
  initial: readonly number[];
  labels: AlertDaysLabels;
  name?: string;
}) {
  const [days, setDays] = useState<number[]>(() =>
    normalize(initial && initial.length > 0 ? initial : [60, 30, 7]),
  );
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);

  function addDay(day: number): boolean {
    if (!Number.isInteger(day) || day < 1 || day > MAX_ALERT_DAY) {
      setError(labels.errors.range);
      return false;
    }
    if (days.includes(day)) {
      setError(labels.errors.duplicate);
      return false;
    }
    if (days.length >= MAX_ALERT_DAYS) {
      setError(labels.errors.max);
      return false;
    }
    setError(null);
    setDays(normalize([...days, day]));
    return true;
  }

  function removeDay(day: number): void {
    setError(null);
    setDays(days.filter((value) => value !== day));
  }

  function togglePreset(day: number): void {
    if (days.includes(day)) removeDay(day);
    else addDay(day);
  }

  function addCustom(): void {
    const value = raw.trim();
    if (!/^\d{1,3}$/.test(value)) {
      setError(labels.errors.range);
      return;
    }
    // Keep the typed value when it cannot be added so the person can fix it.
    if (addDay(Number(value))) setRaw("");
  }

  return (
    <fieldset
      data-alert-days="true"
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3 text-xs"
    >
      <legend className="text-xs font-semibold">{labels.legend}</legend>
      <p className="text-[11px] text-muted-foreground">{labels.help}</p>
      <input type="hidden" name={name} value={days.join(",")} />
      <ul className="flex flex-wrap gap-2" aria-label={labels.legend}>
        {days.map((day) => (
          <li
            key={day}
            data-alert-day={day}
            className="flex items-center gap-1 rounded-full border border-border bg-background px-2 py-1 text-xs font-semibold"
          >
            <span>{fillDays(labels.dayTemplate, day)}</span>
            <button
              type="button"
              data-alert-day-remove={day}
              aria-label={fillDays(labels.removeTemplate, day)}
              className="min-h-11 min-w-11 rounded-full px-1 text-muted-foreground"
              onClick={() => removeDay(day)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-semibold text-muted-foreground">
          {labels.presets}
        </span>
        <div className="flex flex-wrap gap-2">
          {ALERT_DAY_PRESETS.map((preset) => {
            const active = days.includes(preset);
            return (
              <button
                key={preset}
                type="button"
                data-alert-day-preset={preset}
                aria-pressed={active}
                className={
                  active
                    ? "min-h-11 rounded-full border border-accent bg-accent px-3 text-xs font-semibold text-accent-foreground"
                    : "min-h-11 rounded-full border border-border bg-background px-3 text-xs font-semibold"
                }
                onClick={() => togglePreset(preset)}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-32 flex-1 flex-col gap-1">
          <span className="text-[11px] font-semibold text-muted-foreground">
            {labels.inputLabel}
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_ALERT_DAY}
            value={raw}
            data-alert-day-input="true"
            onChange={(event) => {
              setRaw(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCustom();
              }
            }}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
        </label>
        <button
          type="button"
          data-alert-day-add="true"
          className="min-h-11 rounded-lg border border-border bg-background px-4 text-xs font-semibold"
          onClick={addCustom}
        >
          {labels.add}
        </button>
      </div>
      {error ? (
        <p role="alert" data-alert-day-error="true" className="text-[11px] text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
