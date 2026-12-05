/**
 * Retention modes from spec §R3, translated to `restic forget` flags.
 * `last-n` keeps a fixed number of snapshots; the other modes keep windows so
 * a year-old monthly copy survives.
 */

import type { RetentionMode, RetentionPolicy } from './types';

const MODES: Record<Exclude<RetentionMode, 'last-n'>, RetentionPolicy> = {
  short: { hourly: 6, daily: 7 },
  standard: { hourly: 24, daily: 7, weekly: 4, monthly: 12 },
  long: { hourly: 48, daily: 30, weekly: 12, monthly: 24 },
};

export function resolveRetention(mode: RetentionMode, keepLast = 5): RetentionPolicy {
  if (mode === 'last-n') return { last: keepLast };
  return { ...MODES[mode] };
}

export function retentionArgs(policy: RetentionPolicy): string[] {
  const flags: [string, number | undefined][] = [
    ['--keep-hourly', policy.hourly],
    ['--keep-daily', policy.daily],
    ['--keep-weekly', policy.weekly],
    ['--keep-monthly', policy.monthly],
    ['--keep-last', policy.last],
  ];
  return flags.flatMap(([flag, value]) =>
    value === undefined ? [] : [flag, String(value)],
  );
}
