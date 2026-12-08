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

/** A task chip, already worded: the pages only decide where it goes. */
export interface TodoTagView {
  text: string;
  tone?: "accent" | "bad";
}

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CALENDAR_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * How far the wall clock of a zone is from UTC at one instant, in
 * milliseconds. Two passes make this right across a DST change: the offset
 * read at the guessed instant is applied, and the offset at the result wins.
 */
function zoneOffset(instant: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const wall = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant of a wall-clock day in a zone; `null` for an unreadable day. */
function instantOf(
  day: string,
  hour: number,
  minute: number,
  timezone: string,
): number | null {
  const date = CALENDAR_DATE.exec(day);
  if (!date) return null;
  const wall = Date.UTC(
    Number(date[1]),
    Number(date[2]) - 1,
    Number(date[3]),
    hour,
    minute,
  );
  try {
    let instant = wall - zoneOffset(wall, timezone);
    const corrected = wall - zoneOffset(instant, timezone);
    if (corrected !== instant) instant = corrected;
    return instant;
  } catch {
    // An unknown zone name must not break the list: read it as UTC.
    return wall;
  }
}

/**
 * Whether a deadline has passed, in its list's timezone, as the app's
 * `isTodoOverdue` does: its own hour, or the end of the day when it has none.
 */
export function isTaskOverdue(
  dueOn: string | null,
  dueTime: string | null,
  timezone: string,
  now: Date = new Date(),
): boolean {
  if (dueOn === null) return false;
  const time = dueTime === null ? null : CALENDAR_TIME.exec(dueTime);
  // No hour: the deadline is the end of the day, so the instant is the next
  // midnight, exactly as `coalesce(due_time, time '24:00')` in SQL.
  const instant = time
    ? instantOf(dueOn, Number(time[1]), Number(time[2]), timezone)
    : instantOf(dueOn, 24, 0, timezone);
  return instant !== null && now.getTime() >= instant;
}

/** The planned day as its own chip, when the task has one. */
export function plannedTag(
  task: DisplayTask,
  locale: Locale,
  tr: Translator,
): TodoTagView | null {
  if (task.plannedOn === null) return null;
  const day = formatCalendarDate(task.plannedOn, locale);
  const value = task.plannedTime === null ? day : `${day} · ${task.plannedTime}`;
  return { text: tr("Planned for {date}", { date: value }) };
}

/** The deadline as its own chip, red once its list's day is over. */
export function dueTag(
  task: DisplayTask & { state: "pending" | "done" },
  zone: { timezone: string; now?: Date },
  locale: Locale,
  tr: Translator,
): TodoTagView | null {
  if (task.dueOn === null) return null;
  const day = formatCalendarDate(task.dueOn, locale);
  const value = task.dueTime === null ? day : `${day} · ${task.dueTime}`;
  const overdue =
    task.state !== "done" &&
    isTaskOverdue(task.dueOn, task.dueTime, zone.timezone, zone.now ?? new Date());
  return { text: tr("Due: {date}", { date: value }), tone: overdue ? "bad" : undefined };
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

/**
 * When a request stops asking, in the caller's language and with its local
 * time: the server sends the UTC instant, so the day is taken from it as-is
 * (the request is short-lived and the exact minute is what the row needs).
 */
export function requestExpiryLabel(expiresAt: string, locale: Locale, tr: Translator): string {
  const day = formatCalendarDate(expiresAt.slice(0, 10), locale);
  const time = expiresAt.slice(11, 16);
  return tr("expires {date}", { date: `${day} ${time}` });
}

/** The season's period: weekly, monthly, yearly, or open-ended. */
export function seasonPeriodLabel(
  period: "infinite" | "weekly" | "monthly" | "yearly",
  tr: Translator,
): string {
  if (period === "weekly") return tr("Weekly");
  if (period === "monthly") return tr("Monthly");
  if (period === "yearly") return tr("Yearly");
  return tr("Endless");
}
