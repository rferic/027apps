/**
 * Pure scheduling decision. GitHub's cron is imprecise (it has run 1–3 times
 * a day for a 5-minute tick), so the workflow ticks every 15 minutes and this
 * function decides whether a run is actually due. No database, no system clock.
 */

import type { BackupConfig } from './types';

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
}

const HOUR_MS = 60 * 60 * 1000;

function localParts(date: Date, timeZone: string): LocalParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
  };
}

function dayKey(parts: LocalParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function addLocalDays(parts: LocalParts, days: number): LocalParts {
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: parts.hour,
  };
}

function daysBetween(later: LocalParts, earlier: LocalParts): number {
  const a = Date.UTC(later.year, later.month - 1, later.day);
  const b = Date.UTC(earlier.year, earlier.month - 1, earlier.day);
  return Math.round((a - b) / (24 * HOUR_MS));
}

/** The UTC instant of a local wall-clock hour, iterated twice for DST edges. */
function instantOfLocalHour(parts: LocalParts, hour: number, timeZone: string): Date {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, hour);
  let guess = target;
  for (let i = 0; i < 2; i += 1) {
    const actual = localParts(new Date(guess), timeZone);
    guess += target - Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour);
  }
  return new Date(guess);
}

/**
 * R1/R2: a scheduled run is due when one full interval has passed since the
 * last **scheduled** success. Daily and weekly compare local calendar days, not
 * 24 h spans, so the DST changes neither duplicate nor skip a run.
 */
export function isBackupDue(
  now: Date,
  lastSuccessAt: Date | null,
  config: BackupConfig,
): boolean {
  if (!config.enabled) return false;
  // Never backed up: waiting for the preferred hour risks losing the only data
  // there is. The first run goes now; later runs respect the slot.
  if (lastSuccessAt === null) return true;

  if (config.every === 'hourly') {
    if (now.getTime() - lastSuccessAt.getTime() < HOUR_MS) return false;
    if (config.hourlyMode === 'interval') return true;
    // `slot`: the first run of a new local day waits for the configured hour;
    // once it has run, the rest of the day is a plain hourly cadence.
    const nowLocal = localParts(now, config.timezone);
    const lastLocal = localParts(lastSuccessAt, config.timezone);
    return !(dayKey(nowLocal) !== dayKey(lastLocal) && nowLocal.hour < config.hour);
  }

  const nowLocal = localParts(now, config.timezone);
  const lastLocal = localParts(lastSuccessAt, config.timezone);
  if (nowLocal.hour < config.hour) return false;
  if (config.every === 'daily') return dayKey(nowLocal) !== dayKey(lastLocal);
  return daysBetween(nowLocal, lastLocal) >= 7;
}

/** The next instant a scheduled run could fire, for the panel's countdown. */
export function nextDueAt(
  now: Date,
  lastSuccessAt: Date | null,
  config: BackupConfig,
): Date {
  if (config.every === 'hourly') {
    if (config.hourlyMode === 'slot' && lastSuccessAt) {
      const nowLocal = localParts(now, config.timezone);
      const lastLocal = localParts(lastSuccessAt, config.timezone);
      if (dayKey(nowLocal) !== dayKey(lastLocal) && nowLocal.hour < config.hour) {
        return instantOfLocalHour(nowLocal, config.hour, config.timezone);
      }
    }
    return lastSuccessAt ? new Date(lastSuccessAt.getTime() + HOUR_MS) : new Date(now);
  }

  const nowLocal = localParts(now, config.timezone);
  if (!lastSuccessAt) {
    const candidate = instantOfLocalHour(nowLocal, config.hour, config.timezone);
    return candidate.getTime() <= now.getTime()
      ? instantOfLocalHour(addLocalDays(nowLocal, 1), config.hour, config.timezone)
      : candidate;
  }

  const lastLocal = localParts(lastSuccessAt, config.timezone);
  if (config.every === 'daily') {
    const target =
      dayKey(lastLocal) === dayKey(nowLocal) ? addLocalDays(nowLocal, 1) : nowLocal;
    const candidate = instantOfLocalHour(target, config.hour, config.timezone);
    return candidate.getTime() <= now.getTime()
      ? instantOfLocalHour(addLocalDays(target, 1), config.hour, config.timezone)
      : candidate;
  }

  const weeklyTarget = addLocalDays(lastLocal, 7);
  const candidate = instantOfLocalHour(weeklyTarget, config.hour, config.timezone);
  return candidate.getTime() <= now.getTime() ? new Date(now) : candidate;
}
