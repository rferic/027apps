import type { Locale } from "@027apps/i18n/types.js";
import type { TodoRecurrence } from "@027apps/todo/domain/types.js";
import { formatCalendarDate } from "./format";
import type { Translator } from "./types";

/** The task fields the list and the detail paint, already narrowed. */
export interface DisplayTask {
  dueOn: string | null;
  dueTime: string | null;
  plannedOn: string | null;
  plannedTime: string | null;
  recurrence: TodoRecurrence;
  repeatUntil: string | null;
  assigneeId: string | null;
  assigneeName: string;
  power: number | null;
}

/** Daily, weekly, monthly or yearly; a one-off task has no recurrence. */
export function recurrenceLabel(
  recurrence: TodoRecurrence,
  tr: Translator,
): string | null {
  if (recurrence === "none") return null;
  if (recurrence === "daily") return tr("Daily");
  if (recurrence === "weekly") return tr("Weekly");
  if (recurrence === "monthly") return tr("Monthly");
  return tr("Yearly");
}

/**
 * The due line of a task: a calendar day in the request language, plus its
 * local time when it has one. A task without a deadline falls back to its
 * planned day, and a task with neither says so with `null`.
 */
export function dueLabel(task: DisplayTask, locale: Locale, tr: Translator): string | null {
  if (task.dueOn !== null) {
    const day = formatCalendarDate(task.dueOn, locale);
    return task.dueTime === null ? day : `${day} · ${task.dueTime}`;
  }
  if (task.plannedOn !== null) {
    const day = formatCalendarDate(task.plannedOn, locale);
    const value = task.plannedTime === null ? day : `${day} · ${task.plannedTime}`;
    return tr("Planned for {date}", { date: value });
  }
  return null;
}

/**
 * "Daily · until 31 dic 2026" for a repeating task, so the end date is read in
 * the same language as the rest of the screen.
 */
export function repeatLabel(task: DisplayTask, locale: Locale, tr: Translator): string | null {
  const base = recurrenceLabel(task.recurrence, tr);
  if (base === null) return null;
  if (task.repeatUntil === null) return base;
  return `${base} · ${tr("Until {date}", { date: formatCalendarDate(task.repeatUntil, locale) })}`;
}

/** `Unassigned`, `Yours` or the holder's name. */
export function assigneeLabel(task: DisplayTask, userId: string, tr: Translator): string {
  if (task.assigneeId === null) return tr("Unassigned");
  if (task.assigneeId === userId) return tr("Yours");
  return tr("By {name}", { name: task.assigneeName });
}

/** The power chip, or `null` while the task carries no power. */
export function powerLabel(task: DisplayTask): string | null {
  return task.power === null ? null : `⚡ ${task.power}`;
}

/** The history line of one period, e.g. `25 nov 2026 → 1 dic 2026`. */
export function periodLabel(
  period: { start: string; end: string },
  locale: Locale,
  tr: Translator,
): string {
  return tr("{start} → {end}", {
    start: formatCalendarDate(period.start, locale),
    end: formatCalendarDate(period.end, locale),
  });
}
