/**
 * The UTC instant of a routine take `(date, time)` in its frozen timezone
 * (sprint 30 spec §5.6). A single place in the domain owns the DST rules, and
 * `routine_scheduled_at` in SQL plus the shared case table mirror them.
 *
 * - Normal local time: its own offset.
 * - Nonexistent local time (spring-forward gap): the first valid instant after
 *   the jump (the transition instant).
 * - Ambiguous local time (fall-back overlap): the first occurrence, i.e. the
 *   earlier instant (the DST offset).
 *
 * Changing the instance timezone later never moves a take already created:
 * the routine stores its own `tz` and callers pass that value.
 */

import { validationError } from "./errors";
import {
  localWallMilliseconds,
  requireCalendarDate,
  requireLocalTime,
  requireTimeZone,
  utcMilliseconds,
} from "./datetime";

const DAY_MS = 86_400_000;

export function scheduledInstant(date: string, time: string, tz: string): string {
  const day = requireCalendarDate(date, "date");
  const clock = requireLocalTime(time, "time");
  const zone = requireTimeZone(tz, "tz");

  const [year, month, dayOfMonth] = day.split("-").map(Number) as [number, number, number];
  const [hour, minute] = clock.split(":").map(Number) as [number, number];
  const wallMs = utcMilliseconds(year, month, dayOfMonth, hour, minute, 0, 0);

  // Probe from one day before and one day after the wall clock time read as
  // UTC: a DST transition near the date is always captured by these offsets.
  const beforeProbe = wallMs - DAY_MS;
  const afterProbe = wallMs + DAY_MS;
  const offsetBefore = localWallMilliseconds(beforeProbe, zone) - beforeProbe;
  const offsetAfter = localWallMilliseconds(afterProbe, zone) - afterProbe;

  const candidateBefore = wallMs - offsetBefore;
  const candidateAfter = wallMs - offsetAfter;
  const validBefore = localWallMilliseconds(candidateBefore, zone) === wallMs;
  const validAfter = localWallMilliseconds(candidateAfter, zone) === wallMs;

  if (validBefore && validAfter) {
    // Overlap: the take exists twice; it fires once, at the earlier instant.
    return new Date(Math.min(candidateBefore, candidateAfter)).toISOString();
  }
  if (validBefore) return new Date(candidateBefore).toISOString();
  if (validAfter) return new Date(candidateAfter).toISOString();

  // Gap: the wall time does not exist. Find the first instant whose local wall
  // clock has reached or passed the requested wall time.
  let low = Math.min(candidateBefore, candidateAfter);
  let high = Math.max(candidateBefore, candidateAfter);
  if (localWallMilliseconds(low, zone) >= wallMs) {
    throw validationError("tz", "could not resolve the local time");
  }
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (localWallMilliseconds(middle, zone) >= wallMs) {
      high = middle;
    } else {
      low = middle;
    }
  }
  return new Date(high).toISOString();
}
