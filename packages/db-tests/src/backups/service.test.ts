import { describe, expect, it } from 'vitest';
import type { ClientBase } from 'pg';
import { withClient, query } from '../pg.js';
import { createBackupService } from '@027apps/core/backups/service.js';
import type { BackupConfig } from '@027apps/core/backups/types.js';

/**
 * The claim is what makes a 15-minute tick idempotent. These run against the
 * real table and its partial unique index, inside one transaction so each test
 * starts from an empty history. The production runner opens its own
 * transaction; here the outer one is the test's.
 */

const config: BackupConfig = {
  enabled: true,
  every: 'hourly',
  hourlyMode: 'interval',
  hour: 3,
  timezone: 'UTC',
  retention: { hourly: 24, daily: 7 },
};

function dbOf(c: ClientBase) {
  return {
    async query(sql: string, params: unknown[] = []) {
      return query(c, sql, params);
    },
  };
}

function serviceOf(c: ClientBase, now: Date) {
  const db = dbOf(c);
  return createBackupService({ db, withTransaction: (fn) => fn(db), now: () => now });
}

describe('backup service — claim and finish (real table)', () => {
  it('gives the run to one tick and refuses the second inside the interval', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const service = serviceOf(c, now);

        const first = await service.claimDueRun(config, 'schedule');
        expect('runId' in first).toBe(true);

        const second = await service.claimDueRun(config, 'schedule');
        expect('due' in second).toBe(true);
        if ('due' in second) expect(second.nextDueAt).toBeInstanceOf(Date);

        // The transaction is still usable: the refused insert did not abort it.
        const { rows } = await query(c, `select count(*)::int as n from public.backup_runs`);
        expect(Number(rows[0]!.n)).toBe(1);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('marks a run stuck for over 40 minutes as failed and claims the next one', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const stale = new Date(now.getTime() - 41 * 60 * 1000);
        const { rows } = await query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at)
           values ('schedule', 'running', $1) returning id`,
          [stale],
        );
        const staleId = String(rows[0]!.id);

        const service = serviceOf(c, now);
        const result = await service.claimDueRun(config, 'schedule');
        expect('runId' in result).toBe(true);

        const after = await query(c, `select status, error from public.backup_runs where id = $1`, [
          staleId,
        ]);
        expect(after.rows[0]!.status).toBe('failed');
        expect(String(after.rows[0]!.error)).toMatch(/stale/);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('does not claim again while the last success is inside the interval', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        await query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at, finished_at)
           values ('schedule', 'success', $1, $1)`,
          [new Date(now.getTime() - 10 * 60 * 1000)],
        );

        const service = serviceOf(c, now);
        const result = await service.claimDueRun(config, 'schedule');
        expect('due' in result).toBe(true);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('claims again once the hour has elapsed', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        await query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at, finished_at)
           values ('schedule', 'success', $1, $1)`,
          [new Date(now.getTime() - 61 * 60 * 1000)],
        );

        const service = serviceOf(c, now);
        const result = await service.claimDueRun(config, 'schedule');
        expect('runId' in result).toBe(true);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('refuses a manual run while another one is running', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        await query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at)
           values ('schedule', 'running', $1)`,
          [now],
        );
        const service = serviceOf(c, now);
        await expect(service.claimDueRun(config, 'manual')).rejects.toMatchObject({
          code: 'conflict',
        });
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('finishes a run once, then reports conflict and not_found', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const service = serviceOf(c, now);
        const claimed = await service.claimDueRun(config, 'manual');
        if (!('runId' in claimed)) throw new Error('expected a claim');

        await service.finishRun(claimed.runId, {
          status: 'success',
          snapshotId: 'abc123',
          sizeBytes: 900_000,
          durationMs: 80_000,
          schemaVersion: 44,
        });
        await expect(service.finishRun(claimed.runId, { status: 'failed' })).rejects.toMatchObject({
          code: 'conflict',
        });
        await expect(
          service.finishRun('00000000-0000-4000-8000-000000000000', { status: 'failed' }),
        ).rejects.toMatchObject({ code: 'not_found' });

        const listed = await service.listRuns(10);
        expect(listed[0]?.snapshotId).toBe('abc123');
        expect(listed[0]?.schemaVersion).toBe(44);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('does not abort the transaction when a scheduled tick loses to a running manual run', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const service = serviceOf(c, now);
        const manual = await service.claimDueRun(config, 'manual');
        expect('runId' in manual).toBe(true);
        const tick = await service.claimDueRun(config, 'schedule');
        expect('due' in tick).toBe(true);
        const { rows } = await query(c, `select count(*)::int as n from public.backup_runs`);
        expect(Number(rows[0]!.n)).toBe(1);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('does not fail a run started 39 minutes ago', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const { rows } = await query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at)
           values ('schedule', 'running', $1) returning id`,
          [new Date(now.getTime() - 39 * 60 * 1000)],
        );
        const service = serviceOf(c, now);
        await service.claimDueRun(config, 'schedule');
        const after = await query(c, `select status from public.backup_runs where id = $1`, [
          rows[0]!.id,
        ]);
        expect(after.rows[0]!.status).toBe('running');
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('creates no row when finishing an unknown id', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const service = serviceOf(c, new Date('2026-12-05T10:00:00Z'));
        await expect(
          service.finishRun('00000000-0000-4000-8000-000000000000', { status: 'failed' }),
        ).rejects.toMatchObject({ code: 'not_found' });
        const { rows } = await query(c, `select count(*)::int as n from public.backup_runs`);
        expect(Number(rows[0]!.n)).toBe(0);
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('clears the encrypted restore target when the run finishes', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const service = serviceOf(c, now);
        const claimed = await service.claimDueRun(config, 'restore');
        if (!('runId' in claimed)) throw new Error('expected a claim');
        await service.saveTargetUrl(claimed.runId, 'v1:a:b:c');
        await service.finishRun(claimed.runId, { status: 'success' });
        const { rows } = await query(
          c,
          `select target_url_encrypted from public.backup_runs where id = $1`,
          [claimed.runId],
        );
        expect(rows[0]!.target_url_encrypted).toBeNull();
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });

  it('clears the encrypted target of a stale run', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      try {
        const now = new Date('2026-12-05T10:00:00Z');
        const { rows } = await query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at, target_url_encrypted)
           values ('restore', 'running', $1, 'v1:a:b:c') returning id`,
          [new Date(now.getTime() - 41 * 60 * 1000)],
        );
        const service = serviceOf(c, now);
        await service.claimDueRun(config, 'schedule');
        const after = await query(
          c,
          `select target_url_encrypted from public.backup_runs where id = $1`,
          [rows[0]!.id],
        );
        expect(after.rows[0]!.target_url_encrypted).toBeNull();
      } finally {
        await c.query('ROLLBACK');
      }
    });
  });
});
