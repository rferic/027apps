/**
 * Pure reprojection plans for edit, pause and resume (spec §6.5, §6.6, DT14).
 *
 * - Resolved takes (`done`/`skipped`/`missed`) and anything before today are
 *   never touched: they are history.
 * - Pending takes from today onward that no longer match the next definition
 *   are deleted.
 * - Today's missing expected takes are created only when their instant is in
 *   the future; future days are materialized by the `tick` job when they dawn.
 * - A paused routine deletes today's and future pending takes and creates
 *   nothing. Resuming only materializes today's future times.
 * - Changing participants does not touch takes; the same plan applies.
 */

import {
  type OccurrenceRecord,
  type ProjectedOccurrence,
  type RoutineDefinition,
} from "../types";
import { localDate, parseInstant, requireTimeZone, toIsoInstant, type InstantInput } from "./datetime";
import { routineAppliesOn } from "./projection";
import { scheduledInstant } from "./scheduled-instant";

export interface ReprojectionPlan {
  delete: OccurrenceRecord[];
  create: ProjectedOccurrence[];
  keep: OccurrenceRecord[];
}

function identity(date: string, time: string): string {
  return `${date}|${time}`;
}

export function planReprojection(
  next: RoutineDefinition,
  existing: readonly OccurrenceRecord[],
  now: InstantInput,
): ReprojectionPlan {
  const tz = requireTimeZone(next.tz, "tz");
  const today = localDate(now, tz);
  const nowMs = parseInstant(now, "now").getTime();
  const activeToday = routineAppliesOn(next, today);
  const nextTimes = new Set(next.times);

  const removed: OccurrenceRecord[] = [];
  const kept: OccurrenceRecord[] = [];

  for (const occurrence of existing) {
    if (occurrence.state !== "pending" || occurrence.date < today) {
      kept.push(occurrence);
      continue;
    }
    if (next.pausedAt !== null) {
      removed.push(occurrence);
      continue;
    }
    if (occurrence.date === today) {
      if (activeToday && nextTimes.has(occurrence.time)) kept.push(occurrence);
      else removed.push(occurrence);
      continue;
    }
    if (routineAppliesOn(next, occurrence.date) && nextTimes.has(occurrence.time)) {
      kept.push(occurrence);
    } else {
      removed.push(occurrence);
    }
  }

  const create: ProjectedOccurrence[] = [];
  if (next.pausedAt === null && activeToday) {
    const existingKeys = new Set(existing.map((row) => identity(row.date, row.time)));
    for (const time of next.times) {
      const key = identity(today, time);
      if (existingKeys.has(key)) continue;
      const scheduledAt = scheduledInstant(today, time, tz);
      if (parseInstant(scheduledAt, "scheduledAt").getTime() <= nowMs) continue;
      create.push({ routineId: next.id, date: today, time, scheduledAt });
    }
  }

  return { delete: removed, create, keep: kept };
}

/** Pause plan: same as editing the routine to paused at `now`. */
export function planPause(
  routine: RoutineDefinition,
  existing: readonly OccurrenceRecord[],
  now: InstantInput,
): ReprojectionPlan {
  return planReprojection({ ...routine, pausedAt: toIsoInstant(now, "now") }, existing, now);
}

/** Resume plan: active again; today only gets the times still in the future. */
export function planResume(
  routine: RoutineDefinition,
  existing: readonly OccurrenceRecord[],
  now: InstantInput,
): ReprojectionPlan {
  return planReprojection({ ...routine, pausedAt: null }, existing, now);
}
