/**
 * Reads the backup settings into the pure `BackupConfig`. Values were validated
 * on write, but the seed and a restored database are re-validated here with the
 * catalog schemas, so a hand-edited row cannot reach the scheduler unparsed.
 */

import type { QueryClient } from '../api/rate-limit-storage';
import { CATALOG_DEFAULTS, getSettingMeta } from '../settings/catalog';
import { resolveRetention } from './retention';
import type { BackupConfig, BackupEvery, HourlyMode, RetentionMode } from './types';

const KEYS = [
  'backups.enabled',
  'backups.every',
  'backups.hourly_mode',
  'backups.hour',
  'backups.retention',
  'backups.keep_last',
  'localization.timezone',
] as const;

function read<T>(values: Record<string, unknown>, key: string): T {
  const meta = getSettingMeta(key);
  if (!meta) throw new Error(`unknown backup setting ${key}`);
  const raw = values[key] ?? CATALOG_DEFAULTS[key];
  return meta.schema.parse(raw) as T;
}

export async function loadBackupConfig(db: QueryClient): Promise<BackupConfig> {
  const { rows } = await db.query(
    `SELECT key, value FROM public.settings WHERE key = ANY($1::text[])`,
    [[...KEYS]],
  );
  const values: Record<string, unknown> = {};
  for (const row of rows) values[String(row.key)] = row.value;

  const mode = read<RetentionMode>(values, 'backups.retention');
  return {
    enabled: read<boolean>(values, 'backups.enabled'),
    every: read<BackupEvery>(values, 'backups.every'),
    hourlyMode: read<HourlyMode>(values, 'backups.hourly_mode'),
    hour: read<number>(values, 'backups.hour'),
    timezone: read<string>(values, 'localization.timezone'),
    retention: resolveRetention(mode, read<number>(values, 'backups.keep_last')),
  };
}
