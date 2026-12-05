import { describe, expect, it } from 'vitest';
import { isBackupDue, nextDueAt } from './schedule';
import type { BackupConfig } from './types';

const base: BackupConfig = {
  enabled: true,
  every: 'hourly',
  hour: 3,
  timezone: 'Europe/Madrid',
  retention: { hourly: 24, daily: 7 },
};

describe('isBackupDue — hourly', () => {
  it('waits for a full hour since the last success', () => {
    const now = new Date('2026-12-05T01:30:00Z');
    const last = new Date('2026-12-05T01:00:00Z');
    expect(isBackupDue(now, last, base)).toBe(false);
  });

  it('runs once the hour has elapsed', () => {
    const now = new Date('2026-12-05T02:01:00Z');
    const last = new Date('2026-12-05T01:00:00Z');
    expect(isBackupDue(now, last, base)).toBe(true);
  });

  it('runs immediately when nothing has ever succeeded', () => {
    expect(isBackupDue(new Date('2026-12-05T01:30:00Z'), null, base)).toBe(true);
  });
});

describe('isBackupDue — daily slot in Europe/Madrid', () => {
  const daily: BackupConfig = { ...base, every: 'daily' };
  const last = new Date('2026-12-04T02:00:00Z'); // 03:00 local (winter, UTC+1)

  it('does not run before the configured hour', () => {
    const now = new Date('2026-12-05T01:59:00Z'); // 02:59 local
    expect(isBackupDue(now, last, daily)).toBe(false);
  });

  it('runs when the local hour is reached in the new day', () => {
    const now = new Date('2026-12-05T02:00:00Z'); // 03:00 local
    expect(isBackupDue(now, last, daily)).toBe(true);
  });

  it('does not run twice the same local day', () => {
    const now = new Date('2026-12-05T03:00:00Z'); // 04:00 local, same day
    expect(isBackupDue(now, new Date('2026-12-05T02:05:00Z'), daily)).toBe(false);
  });
});

describe('isBackupDue — DST', () => {
  const daily: BackupConfig = { ...base, every: 'daily' };
  // Europe/Madrid springs forward on 2026-03-29: 02:00–02:59 does not exist.
  const last = new Date('2026-03-28T02:00:00Z'); // 03:00 local the day before

  it('skips the missing local hour without running early', () => {
    const now = new Date('2026-03-29T00:30:00Z'); // 01:30 local
    expect(isBackupDue(now, last, daily)).toBe(false);
  });

  it('runs once at the first existing hour of the new day, never twice', () => {
    const now = new Date('2026-03-29T01:00:00Z'); // 03:00 local (CEST)
    expect(isBackupDue(now, last, daily)).toBe(true);
    const after = new Date('2026-03-29T01:05:00Z'); // 03:05 local, same day
    expect(isBackupDue(after, now, daily)).toBe(false);
  });
});

describe('isBackupDue — weekly and disabled', () => {
  const weekly: BackupConfig = { ...base, every: 'weekly' };
  const last = new Date('2026-11-28T02:00:00Z'); // 03:00 local

  it('waits seven full local days', () => {
    expect(isBackupDue(new Date('2026-12-04T02:00:00Z'), last, weekly)).toBe(false);
    expect(isBackupDue(new Date('2026-12-05T02:00:00Z'), last, weekly)).toBe(true);
  });

  it('never runs when the setting is off', () => {
    expect(isBackupDue(new Date('2026-12-05T02:00:00Z'), null, { ...base, enabled: false })).toBe(false);
  });
});

describe('nextDueAt', () => {
  it('returns the next hourly boundary', () => {
    const now = new Date('2026-12-05T01:30:00Z');
    expect(nextDueAt(now, new Date('2026-12-05T01:00:00Z'), base).toISOString()).toBe(
      '2026-12-05T02:00:00.000Z',
    );
  });

  it('points at the configured local hour for a daily backup', () => {
    const now = new Date('2026-12-05T01:30:00Z'); // 02:30 local
    const next = nextDueAt(now, new Date('2026-12-04T02:00:00Z'), { ...base, every: 'daily' });
    expect(next.toISOString()).toBe('2026-12-05T02:00:00.000Z'); // 03:00 local
  });
});
