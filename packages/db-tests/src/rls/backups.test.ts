import { describe, expect, it } from 'vitest';
import type { ClientBase } from 'pg';
import { withClient, query, count, impersonate, impersonateAnon, createTestUser } from '../pg.js';

/**
 * `public.backup_runs`: admins read, members and anon see nothing, and every
 * direct write is refused (only the door's service role writes). The partial
 * unique index is pinned too: two running rows can never coexist.
 */

async function seedRun(
  c: ClientBase,
  opts: { status?: 'running' | 'success' | 'failed'; trigger?: string } = {},
) {
  const { rows } = await query(
    c,
    `insert into public.backup_runs (trigger, status, claimed_at)
     values ($1, $2, now())
     returning id`,
    [opts.trigger ?? 'schedule', opts.status ?? 'success'],
  );
  return String(rows[0]!.id);
}

describe('RLS: backup_runs', () => {
  it('an admin reads the run history', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      await seedRun(c);
      const { id } = await createTestUser(c, { email: `ba-${Date.now()}@test.local`, role: 'admin' });
      await impersonate(c, id);
      await expect(count(c, 'select count(*) from public.backup_runs')).resolves.toBe(1);
      await c.query('ROLLBACK');
    });
  });

  it('a regular member reads nothing', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      await seedRun(c);
      const { id } = await createTestUser(c, { email: `bu-${Date.now()}@test.local`, role: 'user' });
      await impersonate(c, id);
      await expect(count(c, 'select count(*) from public.backup_runs')).resolves.toBe(0);
      await c.query('ROLLBACK');
    });
  });

  it('anon cannot read the history (no grant, not merely filtered)', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      await seedRun(c);
      await impersonateAnon(c);
      await expect(count(c, 'select count(*) from public.backup_runs')).rejects.toThrowError(
        /permission denied/i,
      );
      await c.query('ROLLBACK');
    });
  });

  it('a member cannot insert or update a run directly', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      const runId = await seedRun(c);
      const { id } = await createTestUser(c, { email: `bw-${Date.now()}@test.local`, role: 'user' });
      await impersonate(c, id);

      await c.query('SAVEPOINT sp1');
      await expect(
        query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at)
           values ('manual', 'running', now())`,
        ),
      ).rejects.toThrowError(/permission denied|row-level security/i);
      await c.query('ROLLBACK TO SAVEPOINT sp1');

      await c.query('SAVEPOINT sp2');
      await expect(
        query(c, `update public.backup_runs set status = 'failed' where id = $1`, [runId]),
      ).rejects.toThrowError(/permission denied|row-level security/i);
      await c.query('ROLLBACK TO SAVEPOINT sp2');
      await c.query('ROLLBACK');
    });
  });

  it('only one run can be running at a time', async () => {
    await withClient(async (c) => {
      await c.query('BEGIN');
      await seedRun(c, { status: 'running' });
      await c.query('SAVEPOINT sp1');
      await expect(
        query(
          c,
          `insert into public.backup_runs (trigger, status, claimed_at)
           values ('schedule', 'running', now())`,
        ),
      ).rejects.toThrowError(/duplicate key|unique/i);
      await c.query('ROLLBACK TO SAVEPOINT sp1');
      await c.query('ROLLBACK');
    });
  });
});
