import { describe, expect, it } from 'vitest';
import { loadBackupConfig } from './config';

function dbOf(rows: Record<string, unknown>[]) {
  return {
    async query() {
      return { rows };
    },
  };
}

describe('loadBackupConfig', () => {
  it('builds the config and resolves the retention mode', async () => {
    const config = await loadBackupConfig(
      dbOf([
        { key: 'backups.enabled', value: true },
        { key: 'backups.every', value: 'daily' },
        { key: 'backups.hourly_mode', value: 'slot' },
        { key: 'backups.hour', value: 3 },
        { key: 'backups.retention', value: 'short' },
        { key: 'backups.keep_last', value: 5 },
        { key: 'localization.timezone', value: 'Europe/Madrid' },
      ]),
    );
    expect(config).toEqual({
      enabled: true,
      every: 'daily',
      hourlyMode: 'slot',
      hour: 3,
      timezone: 'Europe/Madrid',
      retention: { hourly: 6, daily: 7 },
    });
  });

  it('falls back to the catalog defaults for missing rows', async () => {
    const config = await loadBackupConfig(dbOf([]));
    expect(config.every).toBe('hourly');
    expect(config.hourlyMode).toBe('interval');
    expect(config.retention).toEqual({ hourly: 24, daily: 7, weekly: 4, monthly: 12 });
  });

  it('rejects a hand-edited value instead of scheduling it', async () => {
    await expect(
      loadBackupConfig(dbOf([{ key: 'backups.every', value: 'every-minute' }])),
    ).rejects.toThrow();
  });
});
