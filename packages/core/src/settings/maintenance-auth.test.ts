import { describe, expect, it } from 'vitest';
import { writeSettings } from './service';
import type { QueryClient } from '../api/rate-limit-storage';
import type { Caller } from '../api/types';

function fakeDb() {
  const sql: string[] = [];
  const db: QueryClient = {
    async query(text: string) {
      sql.push(text.trim().split('\n')[0]!.slice(0, 60));
      if (/^select/i.test(text.trim())) {
        if (/value_encrypted/.test(text)) return { rows: [{ key: 'instance.maintenance_mode', value: null, value_encrypted: null, updated_by: null, updated_at: new Date().toISOString() }] } as any;
        return { rows: [] } as any;
      }
      return { rows: [] } as any;
    },
  } as QueryClient;
  return { db, sql };
}
const deps = () => {
  const { db, sql } = fakeDb();
  return { db, sql, encryption: null, currencies: { async isEnabled() { return true; } } };
};
const admin: Caller = { kind: 'session', userId: 'u2', role: 'admin' };
const root: Caller = { kind: 'session', userId: 'u1', role: 'super_admin' };
const delegated: Caller = { kind: 'delegated', userId: 'u3', role: 'admin' } as unknown as Caller;

describe('maintenance_mode authorization (R10)', () => {
  it('refuses an admin and writes nothing', async () => {
    const d = deps();
    await expect(writeSettings(d, admin, [{ key: 'instance.maintenance_mode', value: true }]))
      .rejects.toMatchObject({ code: 'insufficient_scope' });
    expect(d.sql).toEqual([]);
  });
  it('refuses a delegated caller', async () => {
    const d = deps();
    await expect(writeSettings(d, delegated, [{ key: 'instance.maintenance_mode', value: true }]))
      .rejects.toMatchObject({ code: 'insufficient_scope' });
  });
  it('lets a super_admin through to the write', async () => {
    const d = deps();
    const res = await writeSettings(d, root, [{ key: 'instance.maintenance_mode', value: true }]);
    expect(d.sql.some((q) => q.startsWith('update public.settings'))).toBe(true);
    expect(Array.isArray(res)).toBe(true);
  });
});
