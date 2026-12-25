import { describe, expect, it, vi } from 'vitest';
import {
  createFirstSuperAdmin,
  setupBootstrapTokenMatches,
  type SetupDeps,
} from './setup';

function fakeDeps(options: { installed?: boolean } = {}) {
  const queries: { sql: string; params?: unknown[] }[] = [];
  const createUser = vi.fn(async () => ({ userId: 'user-1' }));
  const deleteUser = vi.fn(async () => undefined);
  const db = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('SELECT id FROM public.profiles')) {
        return { rows: options.installed ? [{ id: 'admin-1' }] : [] };
      }
      return { rows: [] };
    }),
  };
  const deps: SetupDeps = { auth: { createUser, deleteUser }, db };
  return { deps, db, createUser, deleteUser, queries };
}

describe('setupBootstrapTokenMatches', () => {
  it('keeps the open self-hosted flow when no token is configured', () => {
    expect(setupBootstrapTokenMatches(null, undefined)).toBe(true);
    expect(setupBootstrapTokenMatches('anything', '')).toBe(true);
    expect(setupBootstrapTokenMatches(null, '   ')).toBe(true);
  });

  it('requires the exact configured token when one is set', () => {
    expect(setupBootstrapTokenMatches('open-sesame', 'open-sesame')).toBe(true);
    expect(setupBootstrapTokenMatches('open-sesame', ' open-sesame ')).toBe(true);
    expect(setupBootstrapTokenMatches('wrong', 'open-sesame')).toBe(false);
    expect(setupBootstrapTokenMatches(null, 'open-sesame')).toBe(false);
    expect(setupBootstrapTokenMatches('', 'open-sesame')).toBe(false);
  });
});

describe('createFirstSuperAdmin', () => {
  it('answers already_setup before touching Auth once an active super_admin exists', async () => {
    const { deps, db, createUser, deleteUser, queries } = fakeDeps({ installed: true });

    await expect(
      createFirstSuperAdmin(deps, {
        email: 'admin@example.com',
        password: 'long-password',
        displayName: 'Admin',
      }),
    ).rejects.toMatchObject({ code: 'already_setup' });

    expect(createUser).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).toContain('FROM public.profiles');
    expect(queries.some((entry) => entry.sql === 'BEGIN')).toBe(false);
  });

  it('creates the profile under the advisory lock when the instance is open', async () => {
    const { deps, createUser, deleteUser, queries } = fakeDeps({ installed: false });

    await expect(
      createFirstSuperAdmin(deps, {
        email: 'admin@example.com',
        password: 'long-password',
        displayName: 'Admin',
      }),
    ).resolves.toEqual({ userId: 'user-1', email: 'admin@example.com' });

    expect(createUser).toHaveBeenCalledWith('admin@example.com', 'long-password');
    expect(deleteUser).not.toHaveBeenCalled();
    expect(queries.map((entry) => entry.sql)).toEqual([
      'SELECT id FROM public.profiles WHERE role = $1 AND deactivated_at IS NULL LIMIT 1',
      'BEGIN',
      "SELECT pg_advisory_xact_lock(hashtext('core_setup'))",
      'SELECT id FROM public.profiles WHERE role = $1 AND deactivated_at IS NULL LIMIT 1',
      `INSERT INTO public.profiles (id, display_name, role)
       VALUES ($1, $2, 'super_admin')`,
      'COMMIT',
    ]);
  });
});
