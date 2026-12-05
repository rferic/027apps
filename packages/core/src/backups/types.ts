/**
 * Backup runs and their configuration (sprint 20, spec
 * docs/superpowers/specs/2026-12-04-backups-config.md).
 *
 * The heavy work lives in GitHub Actions: Vercel has no `pg_dump`, `restic`
 * nor `psql`. This module only owns the pure decisions (is it due, which
 * retention flags) and the `public.backup_runs` bookkeeping.
 */

export type BackupTrigger = 'schedule' | 'manual' | 'drill' | 'restore';
export type BackupStatus = 'running' | 'success' | 'failed';
export type BackupEvery = 'hourly' | 'daily' | 'weekly';
export type RetentionMode = 'short' | 'standard' | 'long' | 'last-n';
/** Hourly cadence: pure 60-minute interval, or anchored to the daily slot hour. */
export type HourlyMode = 'interval' | 'slot';

export interface RetentionPolicy {
  hourly?: number;
  daily?: number;
  weekly?: number;
  monthly?: number;
  last?: number;
}

export interface BackupConfig {
  enabled: boolean;
  every: BackupEvery;
  /** Only meaningful when `every` is `hourly`. */
  hourlyMode: HourlyMode;
  /** 0–23, in `timezone`. */
  hour: number;
  /** IANA zone borrowed from `localization.timezone`. */
  timezone: string;
  retention: RetentionPolicy;
}

export interface BackupRun {
  id: string;
  trigger: BackupTrigger;
  status: BackupStatus;
  claimedAt: Date;
  finishedAt: Date | null;
  requestedBy: string | null;
  snapshotId: string | null;
  sizeBytes: number | null;
  durationMs: number | null;
  schemaVersion: number | null;
  retention: RetentionPolicy | null;
  targetCounts: Record<string, number> | null;
  sourceCounts: Record<string, number> | null;
  error: string | null;
  createdAt: Date;
}

export interface FinishPatch {
  status: 'success' | 'failed';
  snapshotId?: string | null;
  sizeBytes?: number | null;
  durationMs?: number | null;
  schemaVersion?: number | null;
  error?: string | null;
}
