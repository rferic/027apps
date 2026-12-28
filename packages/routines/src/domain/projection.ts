/**
 * Pure projection of a routine's takes for a local calendar date (spec §6.1).
 * The database is the only place a row is born (T04 job/resolve); a read
 * projects expected takes without writing, and a take without a row is
 * returned as `pending` by the API while the UI may show it as missed once the
 * grace window has passed.
 */

import {
  DEFAULT_ROUTINE_SETTINGS,
  type OccurrenceRecord,
  type OccurrenceStatus,
  type ProjectedOccurrence,
  type RoutineDefinition,
  type RoutineSettings,
} from "../types";
import {
  isoWeekday,
  parseInstant,
  requireCalendarDate,
  type InstantInput,
} from "./datetime";
import { scheduledInstant } from "./scheduled-instant";

/** Whether the routine generates takes on a local calendar date. */
export function routineAppliesOn(
  routine: Pick<RoutineDefinition, "startDate" | "endDate" | "weekdays" | "pausedAt">,
  date: string,
): boolean {
  if (!requireCalendarDate(date, "date")) return false;
  if (routine.pausedAt !== null) return false;
  if (date < routine.startDate) return false;
  if (routine.endDate !== null && date > routine.endDate) return false;
  return routine.weekdays.includes(isoWeekday(date));
}

/** Expected takes of one local date, one per routine time, in the stored order. */
export function projectDay(routine: RoutineDefinition, date: string): ProjectedOccurrence[] {
  const day = requireCalendarDate(date, "date");
  if (!routineAppliesOn(routine, day)) return [];
  return routine.times.map((time) => ({
    routineId: routine.id,
    date: day,
    time,
    scheduledAt: scheduledInstant(day, time, routine.tz),
  }));
}

/**
 * The state a non-materialised take shows once its deadline has passed. This
 * is a pure display helper: reads never write and the `tick` job is the only
 * writer of `missed` (DT8).
 */
export function derivedOccurrenceState(
  occurrence: Pick<OccurrenceRecord, "scheduledAt">,
  now: InstantInput,
  settings: RoutineSettings = DEFAULT_ROUTINE_SETTINGS,
): Extract<OccurrenceStatus, "pending" | "missed"> {
  const scheduledMs = parseInstant(occurrence.scheduledAt, "scheduledAt").getTime();
  const nowMs = parseInstant(now, "now").getTime();
  const deadline = scheduledMs + settings.missedAfterMinutes * 60_000;
  return nowMs >= deadline ? "missed" : "pending";
}
