/**
 * `public.backup_runs` bookkeeping: the claim (one running run at a time), the
 * finish patch and the reads the panel needs. The heavy backup itself runs in
 * GitHub Actions; this service never touches `pg_dump` or `restic`.
 */

import { DomainError } from '../errors';
import type { QueryClient } from '../api/rate-limit-storage';
import { isBackupDue, nextDueAt } from './schedule';
import type { BackupConfig, BackupRun, BackupTrigger, FinishPatch, RetentionPolicy } from './types';

export type TransactionRunner = <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;

/** A run still `running` after this long is a crashed job, not a live one. */
export const STALE_RUN_MS = 40 * 60 * 1000;

const LAST_SUCCESS_SQL = `
  SELECT max(finished_at) AS last
    FROM public.backup_runs
   WHERE status = 'success' AND trigger = 'schedule'
`;

const RUNNING_SQL = `SELECT count(*)::int AS n FROM public.backup_runs WHERE status = 'running'`;

const STALE_SQL = `
  UPDATE public.backup_runs
     SET status = 'failed', finished_at = $1, error = 'stale: no report from the job',
         target_url_encrypted = NULL
   WHERE status = 'running' AND claimed_at < $2
`;

const INSERT_SQL = `
  INSERT INTO public.backup_runs (trigger, status, claimed_at, requested_by, retention)
  VALUES ($1, 'running', $2, $3, $4::jsonb)
  ON CONFLICT (status) WHERE status = 'running' DO NOTHING
  RETURNING id
`;

const FINISH_SQL = `
  UPDATE public.backup_runs
     SET status = $2,
         finished_at = $3,
         snapshot_id = coalesce($4, snapshot_id),
         size_bytes = coalesce($5, size_bytes),
         duration_ms = coalesce($6, duration_ms),
         schema_version = coalesce($7, schema_version),
         error = $8,
         target_url_encrypted = NULL
   WHERE id = $1 AND status = 'running'
  RETURNING id
`;

const RUN_SQL = `SELECT status FROM public.backup_runs WHERE id = $1`;

function asDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

function asDateOrNull(value: unknown): Date | null {
  return value == null ? null : asDate(value);
}

function asNumber(value: unknown): number | null {
  return value == null ? null : Number(value);
}

function asRecord(value: unknown): Record<string, number> | null {
  if (value == null || typeof value !== 'object') return null;
  return value as Record<string, number>;
}

function toRun(row: Record<string, unknown>): BackupRun {
  return {
    id: String(row.id),
    trigger: String(row.trigger) as BackupRun['trigger'],
    status: String(row.status) as BackupRun['status'],
    claimedAt: asDate(row.claimed_at),
    finishedAt: asDateOrNull(row.finished_at),
    requestedBy: row.requested_by == null ? null : String(row.requested_by),
    snapshotId: row.snapshot_id == null ? null : String(row.snapshot_id),
    sizeBytes: asNumber(row.size_bytes),
    durationMs: asNumber(row.duration_ms),
    schemaVersion: asNumber(row.schema_version),
    retention: (row.retention as RetentionPolicy | null) ?? null,
    targetCounts: asRecord(row.target_counts),
    sourceCounts: asRecord(row.source_counts),
    error: row.error == null ? null : String(row.error),
    createdAt: asDate(row.created_at),
  };
}

export function createBackupService(deps: {
  db: QueryClient;
  withTransaction: TransactionRunner;
  now: () => Date;
}) {
  return {
    /**
     * Claims a run when the schedule says it is due (or unconditionally for a
     * manual/drill/restore trigger). A partial unique index guarantees a single
     * `running` row, so two concurrent ticks can never both win the claim.
     */
    async claimDueRun(
      config: BackupConfig,
      trigger: BackupTrigger,
      requestedBy?: string,
    ): Promise<{ runId: string; retention: RetentionPolicy } | { due: false; nextDueAt: Date }> {
      const now = deps.now();
      return deps.withTransaction(async (db) => {
        await db.query(STALE_SQL, [now, new Date(now.getTime() - STALE_RUN_MS)]);

        let last: Date | null = null;
        if (trigger === 'schedule') {
          const { rows } = await db.query(LAST_SUCCESS_SQL);
          const value = rows[0]?.last;
          last = value == null ? null : asDate(value);
          if (!isBackupDue(now, last, config)) {
            return { due: false as const, nextDueAt: nextDueAt(now, last, config) };
          }
        } else {
          const { rows } = await db.query(RUNNING_SQL);
          if (Number(rows[0]?.n ?? 0) > 0) throw new DomainError('conflict');
        }

        const { rows } = await db.query(INSERT_SQL, [
          trigger,
          now,
          requestedBy ?? null,
          JSON.stringify(config.retention),
        ]);
        const id = rows[0]?.id;
        if (id == null) {
          // `ON CONFLICT DO NOTHING` keeps the transaction alive: a second tick
          // inside the hour (or a manual run while one is in flight) loses the
          // claim without aborting the surrounding transaction.
          if (trigger !== 'schedule') throw new DomainError('conflict');
          return { due: false as const, nextDueAt: nextDueAt(now, last, config) };
        }
        return { runId: String(id), retention: config.retention };
      });
    },

    async finishRun(id: string, patch: FinishPatch): Promise<void> {
      const now = deps.now();
      const { rows } = await deps.db.query(FINISH_SQL, [
        id,
        patch.status,
        now,
        patch.snapshotId ?? null,
        patch.sizeBytes ?? null,
        patch.durationMs ?? null,
        patch.schemaVersion ?? null,
        patch.error ?? null,
      ]);
      if (rows.length > 0) return;
      const existing = await deps.db.query(RUN_SQL, [id]);
      throw new DomainError(existing.rows.length === 0 ? 'not_found' : 'conflict');
    },

    async getRun(id: string): Promise<BackupRun | null> {
      const { rows } = await deps.db.query(`SELECT * FROM public.backup_runs WHERE id = $1`, [id]);
      return rows[0] ? toRun(rows[0]) : null;
    },

    async listRuns(limit: number): Promise<BackupRun[]> {
      const bounded = Math.min(Math.max(Math.trunc(limit), 1), 100);
      const { rows } = await deps.db.query(
        `SELECT * FROM public.backup_runs ORDER BY claimed_at DESC LIMIT $1`,
        [bounded],
      );
      return rows.map(toRun);
    },

    /** Stores the destination of a restore, already encrypted, until the job reads it once. */
    async saveTargetUrl(id: string, encrypted: string): Promise<void> {
      const { rows } = await deps.db.query(
        `UPDATE public.backup_runs SET target_url_encrypted = $2 WHERE id = $1 RETURNING id`,
        [id, encrypted],
      );
      if (rows.length === 0) throw new DomainError('not_found');
    },

    async clearTargetUrl(id: string): Promise<void> {
      await deps.db.query(
        `UPDATE public.backup_runs SET target_url_encrypted = NULL WHERE id = $1`,
        [id],
      );
    },

    async saveSourceCounts(id: string, source: Record<string, number>): Promise<void> {
      const { rows } = await deps.db.query(
        `UPDATE public.backup_runs SET source_counts = $2::jsonb WHERE id = $1 RETURNING id`,
        [id, JSON.stringify(source)],
      );
      if (rows.length === 0) throw new DomainError('not_found');
    },

    async saveTargetCounts(id: string, target: Record<string, number>): Promise<void> {
      const { rows } = await deps.db.query(
        `UPDATE public.backup_runs SET target_counts = $2::jsonb WHERE id = $1 RETURNING id`,
        [id, JSON.stringify(target)],
      );
      if (rows.length === 0) throw new DomainError('not_found');
    },
  };
}
