import { describe, expect, it } from 'vitest';
import { resolveRetention, retentionArgs } from './retention';

describe('resolveRetention', () => {
  it('maps standard to the current 7/4/12 policy plus hourly', () => {
    expect(resolveRetention('standard')).toEqual({
      hourly: 24,
      daily: 7,
      weekly: 4,
      monthly: 12,
    });
  });

  it('maps short without a monthly window', () => {
    expect(resolveRetention('short')).toEqual({ hourly: 6, daily: 7 });
  });

  it('maps long to a deeper policy', () => {
    expect(resolveRetention('long')).toEqual({ hourly: 48, daily: 30, weekly: 12, monthly: 24 });
  });

  it('maps last-n to a single count', () => {
    expect(resolveRetention('last-n', 5)).toEqual({ last: 5 });
  });
});

describe('retentionArgs', () => {
  it('produces the exact standard flags', () => {
    expect(retentionArgs(resolveRetention('standard'))).toEqual([
      '--keep-hourly',
      '24',
      '--keep-daily',
      '7',
      '--keep-weekly',
      '4',
      '--keep-monthly',
      '12',
    ]);
  });

  it('produces only --keep-last for last-n', () => {
    expect(retentionArgs(resolveRetention('last-n', 5))).toEqual(['--keep-last', '5']);
  });

  it('short never mentions monthly', () => {
    expect(retentionArgs(resolveRetention('short'))).not.toContain('--keep-monthly');
  });

  it('ignores missing windows instead of emitting undefined', () => {
    expect(retentionArgs({ daily: 7 })).toEqual(['--keep-daily', '7']);
  });
});
