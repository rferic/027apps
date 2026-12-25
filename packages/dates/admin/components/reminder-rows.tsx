"use client";

import { useRef, useState } from "react";
import type { EventReminderUnit } from "@027apps/core/api/event-links.js";
import { Select } from "./select";

export interface ReminderLabels {
  reminders: string;
  reminderN: string;
  unit: string;
  days: string;
  hours: string;
  remove: string;
  removeReminderN: string;
  addReminder: string;
  empty: string;
  maxRemindersNote: string;
}

interface ReminderRow {
  id: number;
  value: string;
  unit: EventReminderUnit;
}

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LABEL = "flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground";
const SECONDARY =
  "min-h-11 rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

function withNumber(template: string, n: number): string {
  return template.replace("{n}", String(n));
}

/**
 * Reminder editor: lists the event's current reminders, each with a value and
 * a unit, and lets the user add rows up to the module's maximum or remove them.
 * Every row renders the same `reminder_value` / `reminder_unit` fields the
 * server parser already reads, in row order.
 */
export function ReminderRows({
  reminders,
  maxReminders,
  defaultReminderValue,
  defaultReminderUnit,
  labels,
}: {
  reminders: readonly { value: number; unit: EventReminderUnit }[];
  maxReminders: number;
  defaultReminderValue: number;
  defaultReminderUnit: EventReminderUnit;
  labels: ReminderLabels;
}) {
  const nextId = useRef(reminders.length);
  const [rows, setRows] = useState<ReminderRow[]>(() =>
    reminders.map((reminder, index) => ({
      id: index,
      value: String(reminder.value),
      unit: reminder.unit,
    })),
  );

  function addRow() {
    setRows((current) => {
      if (current.length >= maxReminders) return current;
      const row: ReminderRow = {
        id: nextId.current,
        value: String(defaultReminderValue),
        unit: defaultReminderUnit,
      };
      nextId.current += 1;
      return [...current, row];
    });
  }

  function removeRow(id: number) {
    setRows((current) => current.filter((row) => row.id !== id));
  }

  function updateRow(id: number, patch: Partial<Pick<ReminderRow, "value" | "unit">>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  const canAdd = rows.length < maxReminders;

  return (
    <fieldset className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <legend className="px-1 text-xs font-semibold">{labels.reminders}</legend>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{labels.empty}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((row, index) => (
            <div key={row.id} className="flex flex-wrap items-end gap-2">
              <label className={`${LABEL} w-36`}>
                {withNumber(labels.reminderN, index + 1)}
                <input
                  type="number"
                  name="reminder_value"
                  min={1}
                  max={365}
                  step={1}
                  value={row.value}
                  onChange={(event) => updateRow(row.id, { value: event.target.value })}
                  className={INPUT}
                />
              </label>
              <label className={`${LABEL} w-32`}>
                {labels.unit}
                <Select
                  name="reminder_unit"
                  value={row.unit}
                  onChange={(event) =>
                    updateRow(row.id, { unit: event.target.value as EventReminderUnit })
                  }
                >
                  <option value="days">{labels.days}</option>
                  <option value="hours">{labels.hours}</option>
                </Select>
              </label>
              <button
                type="button"
                aria-label={withNumber(labels.removeReminderN, index + 1)}
                onClick={() => removeRow(row.id)}
                className={SECONDARY}
              >
                {labels.remove}
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!canAdd} onClick={addRow} className={SECONDARY}>
          {labels.addReminder}
        </button>
        <p className="text-[11px] text-muted-foreground">{labels.maxRemindersNote}</p>
      </div>
    </fieldset>
  );
}
