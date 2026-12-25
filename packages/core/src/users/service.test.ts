import { describe, expect, it, vi } from 'vitest';
import type { QueryClient } from '../api/rate-limit-storage.js';
import type { Caller } from '../api/types.js';
import {
  deactivateUser,
  getUser,
  listUserModules,
  listUsers,
  purgeUser,
  restoreUser,
  updateUser,
  type Role,
  type UsersDeps,
} from './service.js';

type ProfileRow = {
  id: string;
  display_name: string;
  email: string;
  locale: string;
  timezone: string;
  theme: string;
  role: Role;
  invite_level?: number | null;
  invited_by?: string | null;
  created_at: string;
  deactivated_at: string | null;
};

function profile(id: string, overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    id,
    display_name: id,
    email: `${id}@example.test`,
    locale: 'en',
    timezone: 'UTC',
    theme: 'system',
    role: 'user',
    created_at: '2026-01-01T00:00:00.000Z',
    deactivated_at: null,
    ...overrides,
  };
}

type CategoryLink = { id: string; name: string };

/** In-memory `profiles` and category memberships backing the service reads. */
function makeDeps(
  initial: ProfileRow[],
  memberships: Record<string, CategoryLink[]> = {},
): {
  deps: UsersDeps;
  profiles: Map<string, ProfileRow>;
  query: ReturnType<typeof vi.fn>;
} {
  const profiles = new Map(initial.map((row) => [row.id, { ...row }]));
  const categories = new Map(
    Object.entries(memberships).map(([id, list]) => [id, list.map((category) => ({ ...category }))]),
  );
  const categoriesOf = (id: string): CategoryLink[] => [...(categories.get(id) ?? [])];

  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    // Detail: one profile plus its categories in a single read.
    if (sql.startsWith('select p.id,') && sql.includes('where p.id = $1')) {
      const row = profiles.get(String(params[0]));
      return { rows: row ? [{ ...row, categories: categoriesOf(row.id) }] : [] };
    }
    if (
      sql.startsWith(
        'select id from public.profiles where role = \'super_admin\' and deactivated_at is null',
      )
    ) {
      const roots = [...profiles.values()]
        .filter((row) => row.role === 'super_admin' && row.deactivated_at === null)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
      return { rows: roots[0] ? [{ id: roots[0].id }] : [] };
    }
    if (sql.startsWith('select id from public.profiles where role = \'super_admin\'')) {
      const roots = [...profiles.values()]
        .filter((row) => row.role === 'super_admin')
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
      return { rows: roots[0] ? [{ id: roots[0].id }] : [] };
    }
    // Paginated list: q, role, state, category, limit, offset, email search, inviter.
    if (sql.startsWith('select p.id')) {
      const [pattern, role, state, category, limit, offset, emailSearch, invitedBy] = params as [
        string | null,
        Role | null,
        boolean | null,
        string | null,
        number,
        number,
        boolean,
        string | null,
      ];
      const needle = pattern ? pattern.replace(/[\\%_]/g, '').toLowerCase() : null;
      const rows = [...profiles.values()]
        .filter(
          (row) =>
            !needle ||
            row.display_name.toLowerCase().includes(needle) ||
            (emailSearch && row.email.toLowerCase().includes(needle)),
        )
        .filter((row) => !role || row.role === role)
        .filter((row) => state === null || (row.deactivated_at === null) === state)
        .filter((row) => !category || categoriesOf(row.id).some((c) => c.id === category))
        .filter((row) => !invitedBy || row.invited_by === invitedBy)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
        .slice(offset, offset + limit)
        .map((row) => ({ ...row, categories: categoriesOf(row.id) }));
      return { rows };
    }
    // Totals: q, role and category; `state` filters the page and `total`,
    // while `active_total` keeps counting active profiles among the matches.
    if (sql.startsWith('select count(*) filter')) {
      const [pattern, role, state, category, emailSearch, invitedBy] = params as [
        string | null,
        Role | null,
        boolean | null,
        string | null,
        boolean,
        string | null,
      ];
      const needle = pattern ? pattern.replace(/[\\%_]/g, '').toLowerCase() : null;
      const matching = [...profiles.values()]
        .filter(
          (row) =>
            !needle ||
            row.display_name.toLowerCase().includes(needle) ||
            (emailSearch && row.email.toLowerCase().includes(needle)),
        )
        .filter((row) => !role || row.role === role)
        .filter((row) => !category || categoriesOf(row.id).some((c) => c.id === category))
        .filter((row) => !invitedBy || row.invited_by === invitedBy);
      const filtered = matching.filter(
        (row) => state === null || (row.deactivated_at === null) === state,
      );
      return {
        rows: [
          {
            n: filtered.length,
            active_total: matching.filter((row) => row.deactivated_at === null).length,
          },
        ],
      };
    }
    if (sql.startsWith('select count(*)::int as n from public.profiles')) {
      const n = [...profiles.values()].filter(
        (row) => row.role === 'super_admin' && row.deactivated_at === null,
      ).length;
      return { rows: [{ n }] };
    }
    if (sql.includes('set deactivated_at = null')) {
      const row = profiles.get(String(params[0]));
      if (row) row.deactivated_at = null;
      return { rows: [] };
    }
    if (sql.includes('set deactivated_at = coalesce(deactivated_at, now())')) {
      const row = profiles.get(String(params[0]));
      if (row && row.deactivated_at === null) row.deactivated_at = '2026-02-01T00:00:00.000Z';
      return { rows: [] };
    }
    if (sql.startsWith('update public.profiles')) {
      const [id, display_name, locale, timezone, theme, role, setLevel, level] = params;
      const row = profiles.get(String(id));
      if (row) {
        if (display_name !== null) row.display_name = String(display_name);
        if (locale !== null) row.locale = String(locale);
        if (timezone !== null) row.timezone = String(timezone);
        if (theme !== null) row.theme = String(theme);
        if (role !== null) row.role = role as Role;
        if (setLevel === true) row.invite_level = level === null ? null : Number(level);
      }
      return { rows: [] };
    }
    if (
      sql.startsWith('update public.api_keys') ||
      sql.startsWith('update public.devices') ||
      sql.startsWith('update public.settings') ||
      sql.startsWith('update public.invitations') ||
      sql.startsWith('update public.join_codes') ||
      sql.startsWith('update public.translations') ||
      sql.startsWith('update public.user_categories') ||
      sql.startsWith('update public.user_modules') ||
      sql.startsWith('update public.user_category_modules') ||
      sql.startsWith('insert into public.event_outbox')
    ) {
      return { rows: [] };
    }
    if (sql.startsWith('delete from auth.users')) {
      profiles.delete(String(params[0]));
      return { rows: [] };
    }
    throw new Error(`unexpected SQL: ${sql}`);
  });

  return {
    deps: { db: { query: query as QueryClient['query'] } },
    profiles,
    query,
  };
}

const session = (userId: string, role: Role): Caller => ({ kind: 'session', userId, role });

describe('updateUser — self role changes', () => {
  it('rejects a session changing its own role', async () => {
    const { deps, profiles } = makeDeps([
      profile('self', { role: 'super_admin' }),
      profile('other', { role: 'admin' }),
    ]);

    await expect(
      updateUser(deps, session('self', 'super_admin'), 'self', { role: 'admin' }),
    ).rejects.toMatchObject({
      code: 'conflict',
      message: 'You cannot change your own role',
    });
    expect(profiles.get('self')?.role).toBe('super_admin');
  });

  it('persists the theme preference on the profile', async () => {
    const { deps, profiles } = makeDeps([profile('self', { role: 'super_admin' })]);

    await updateUser(deps, session('self', 'super_admin'), 'self', { theme: 'dark' });

    expect(profiles.get('self')?.theme).toBe('dark');
  });

  it('lets a plain user persist their own theme and language', async () => {
    const { deps, profiles } = makeDeps([profile('self', { role: 'user' })]);

    await updateUser(deps, session('self', 'user'), 'self', { theme: 'light', locale: 'es' });

    expect(profiles.get('self')?.theme).toBe('light');
    expect(profiles.get('self')?.locale).toBe('es');
  });

  it('refuses a plain user editing another profile', async () => {
    const { deps, profiles } = makeDeps([
      profile('self', { role: 'user' }),
      profile('other', { role: 'user' }),
    ]);

    await expect(
      updateUser(deps, session('self', 'user'), 'other', { theme: 'light' }),
    ).rejects.toMatchObject({ code: 'insufficient_scope' });
    expect(profiles.get('other')?.theme).toBe('system');
  });

  it('refuses an anonymous caller before reading the profile', async () => {
    const { deps } = makeDeps([profile('self', { role: 'user' })]);

    await expect(
      updateUser(deps, { kind: 'anon' }, 'self', { theme: 'dark' }),
    ).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('refuses a delegated key without profile:write editing its owner profile', async () => {
    const { deps, profiles } = makeDeps([profile('self', { role: 'user' })]);
    const readOnly: Caller = {
      kind: 'delegated',
      keyId: 'key-2',
      userId: 'self',
      scopes: ['currencies:read'],
      roleCap: 'user',
    };

    await expect(
      updateUser(deps, readOnly, 'self', { theme: 'dark' }),
    ).rejects.toMatchObject({ code: 'insufficient_scope' });
    expect(profiles.get('self')?.theme).toBe('system');
  });

  it('lets a delegated key edit its own profile but not another', async () => {
    const { deps, profiles } = makeDeps([
      profile('self', { role: 'user' }),
      profile('other', { role: 'user' }),
    ]);
    const delegated: Caller = {
      kind: 'delegated',
      keyId: 'key-1',
      userId: 'self',
      scopes: ['profile:write'],
      roleCap: 'user',
    };

    await updateUser(deps, delegated, 'self', { theme: 'dark' });
    expect(profiles.get('self')?.theme).toBe('dark');

    await expect(
      updateUser(deps, delegated, 'other', { theme: 'dark' }),
    ).rejects.toMatchObject({ code: 'insufficient_scope' });
  });

  it('still lets a super_admin change another person’s role', async () => {
    const { deps, profiles } = makeDeps([
      profile('self', { role: 'super_admin' }),
      profile('other', { role: 'user' }),
    ]);

    const updated = await updateUser(deps, session('self', 'super_admin'), 'other', {
      role: 'admin',
    });

    expect(updated.role).toBe('admin');
    expect(profiles.get('other')?.role).toBe('admin');
  });
});

describe('updateUser — invitation level', () => {
  it('persists the level of a member and exposes it in the view', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('member', { role: 'user', invite_level: 2 }),
    ]);

    const updated = await updateUser(deps, session('root', 'super_admin'), 'member', {
      invitation_level: 3,
    });

    expect(updated.invitation_level).toBe(3);
    expect(profiles.get('member')?.invite_level).toBe(3);
  });

  it('refuses a member without a level', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('member', { role: 'user', invite_level: 2 }),
    ]);

    await expect(
      updateUser(deps, session('root', 'super_admin'), 'member', { invitation_level: null }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    expect(profiles.get('member')?.invite_level).toBe(2);
  });

  it('refuses a level on an administrator', async () => {
    const { deps } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('admin', { role: 'admin' }),
    ]);

    await expect(
      updateUser(deps, session('root', 'super_admin'), 'admin', { invitation_level: 2 }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('promotes a member to admin without demanding the level, clearing it', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('member', { role: 'user', invite_level: 2 }),
    ]);

    const updated = await updateUser(deps, session('root', 'super_admin'), 'member', {
      role: 'admin',
    });

    expect(updated.role).toBe('admin');
    expect(updated.invitation_level).toBeNull();
    expect(profiles.get('member')?.invite_level).toBeNull();
  });

  it('demotes an admin without a level, starting the member at level 1', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('admin', { role: 'admin', invite_level: null }),
    ]);

    const updated = await updateUser(deps, session('root', 'super_admin'), 'admin', {
      role: 'user',
    });

    expect(updated.role).toBe('user');
    expect(updated.invitation_level).toBe(1);
    expect(profiles.get('admin')?.invite_level).toBe(1);
  });

  it('lets an explicit valid level win over the role default', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('admin', { role: 'admin', invite_level: null }),
    ]);

    const updated = await updateUser(deps, session('root', 'super_admin'), 'admin', {
      role: 'user',
      invitation_level: 3,
    });

    expect(updated.invitation_level).toBe(3);
    expect(profiles.get('admin')?.invite_level).toBe(3);
  });

  it('refuses an explicit level that contradicts the resulting role', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('member', { role: 'user', invite_level: 2 }),
      profile('admin', { role: 'admin', invite_level: null }),
    ]);

    await expect(
      updateUser(deps, session('root', 'super_admin'), 'member', {
        role: 'admin',
        invitation_level: 2,
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      updateUser(deps, session('root', 'super_admin'), 'admin', {
        role: 'user',
        invitation_level: null,
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });

    expect(profiles.get('member')?.role).toBe('user');
    expect(profiles.get('member')?.invite_level).toBe(2);
    expect(profiles.get('admin')?.role).toBe('admin');
  });

  it('refuses a level outside 1..20', async () => {
    const { deps } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('member', { role: 'user', invite_level: 2 }),
    ]);

    for (const invitation_level of [0, 21, 2.5]) {
      await expect(
        updateUser(deps, session('root', 'super_admin'), 'member', { invitation_level }),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });

  it('refuses a self-service edit that sets the level', async () => {
    const { deps, profiles } = makeDeps([profile('self', { role: 'user', invite_level: 1 })]);

    await expect(
      updateUser(deps, session('self', 'user'), 'self', { invitation_level: 5 }),
    ).rejects.toMatchObject({ code: 'insufficient_scope' });
    expect(profiles.get('self')?.invite_level).toBe(1);
  });
});

describe('deactivateUser — self deactivation', () => {
  it('rejects a super_admin deactivating their own account', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', {
        role: 'super_admin',
        created_at: '2025-01-01T00:00:00.000Z',
      }),
      profile('self', { role: 'super_admin' }),
    ]);

    await expect(deactivateUser(deps, session('self', 'super_admin'), 'self')).rejects.toMatchObject(
      {
        code: 'conflict',
        message: 'You cannot deactivate your own account',
      },
    );
    expect(profiles.get('self')?.deactivated_at).toBeNull();
  });

  it('still lets a super_admin deactivate another person', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', {
        role: 'super_admin',
        created_at: '2025-01-01T00:00:00.000Z',
      }),
      profile('other', { role: 'admin' }),
    ]);

    const updated = await deactivateUser(deps, session('root', 'super_admin'), 'other');

    expect(updated.deactivated_at).not.toBeNull();
    expect(profiles.get('other')?.deactivated_at).not.toBeNull();
  });

  it('revokes the pending invitations and live join codes of the affected member', async () => {
    const { deps, query } = makeDeps([
      profile('root', { role: 'super_admin', created_at: '2025-01-01T00:00:00.000Z' }),
      profile('other', { role: 'user', invite_level: 1 }),
    ]);

    await deactivateUser(deps, session('root', 'super_admin'), 'other');

    const statements = query.mock.calls.map(([sql]) => String(sql));
    expect(
      statements.some(
        (sql) =>
          sql.includes('update public.invitations set revoked_at = now()') &&
          sql.includes('created_by = $1'),
      ),
    ).toBe(true);
    expect(
      statements.some((sql) => sql.includes('update public.join_codes set used_at = now()')),
    ).toBe(true);
  });

  it('drops the auth sessions after the deactivation commits', async () => {
    const onDeactivated = vi.fn(async () => undefined);
    const { deps, profiles } = makeDeps([
      profile('root', {
        role: 'super_admin',
        created_at: '2025-01-01T00:00:00.000Z',
      }),
      profile('other', { role: 'admin' }),
    ]);
    deps.onDeactivated = onDeactivated;

    await deactivateUser(deps, session('root', 'super_admin'), 'other');

    expect(onDeactivated).toHaveBeenCalledWith('other');
    expect(profiles.get('other')?.deactivated_at).not.toBeNull();
  });

  it('keeps the deactivation when the session cleanup fails', async () => {
    const onDeactivated = vi.fn(async () => {
      throw new Error('auth down');
    });
    const { deps, profiles } = makeDeps([
      profile('root', {
        role: 'super_admin',
        created_at: '2025-01-01T00:00:00.000Z',
      }),
      profile('other', { role: 'admin' }),
    ]);
    deps.onDeactivated = onDeactivated;

    const updated = await deactivateUser(deps, session('root', 'super_admin'), 'other');

    expect(updated.deactivated_at).not.toBeNull();
    expect(profiles.get('other')?.deactivated_at).not.toBeNull();
  });
});

describe('restoreUser', () => {
  it('clears deactivated_at and returns the active view', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', { role: 'super_admin', created_at: '2025-01-01T00:00:00.000Z' }),
      profile('other', { role: 'user', deactivated_at: '2026-02-01T00:00:00.000Z' }),
    ]);

    const restored = await restoreUser(deps, session('root', 'super_admin'), 'other');

    expect(restored.deactivated_at).toBeNull();
    expect(restored.id).toBe('other');
    expect(profiles.get('other')?.deactivated_at).toBeNull();
  });

  it('is idempotent: an already active profile returns 200 without a write', async () => {
    const { deps, profiles, query } = makeDeps([
      profile('root', { role: 'super_admin', created_at: '2025-01-01T00:00:00.000Z' }),
      profile('other', { role: 'user' }),
    ]);

    const restored = await restoreUser(deps, session('root', 'super_admin'), 'other');

    expect(restored.deactivated_at).toBeNull();
    expect(
      query.mock.calls.some(([sql]) => String(sql).includes('set deactivated_at = null')),
    ).toBe(false);
    expect(profiles.get('other')?.deactivated_at).toBeNull();
  });

  it('throws not_found when the profile does not exist', async () => {
    const { deps } = makeDeps([profile('root', { role: 'super_admin' })]);

    await expect(
      restoreUser(deps, session('root', 'super_admin'), 'missing'),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('rejects a caller that is not a session super_admin', async () => {
    const { deps } = makeDeps([
      profile('root', { role: 'super_admin' }),
      profile('admin', { role: 'admin' }),
    ]);

    await expect(restoreUser(deps, session('admin', 'admin'), 'root')).rejects.toMatchObject({
      code: 'insufficient_scope',
    });
    await expect(
      restoreUser(
        deps,
        { kind: 'service', keyId: 'k1', scopes: [], roleCap: 'super_admin' },
        'root',
      ),
    ).rejects.toMatchObject({ code: 'insufficient_scope' });
  });
});

describe('listUsers — role and state filters', () => {
  const PEOPLE = [
    profile('root', { role: 'super_admin' }),
    profile('ana', { role: 'admin', display_name: 'Ana', created_at: '2026-01-02T00:00:00.000Z' }),
    profile('luis', { role: 'user', display_name: 'Luis', created_at: '2026-01-03T00:00:00.000Z' }),
    profile('marta', {
      role: 'user',
      display_name: 'Marta',
      created_at: '2026-01-04T00:00:00.000Z',
      deactivated_at: '2026-02-01T00:00:00.000Z',
    }),
  ];

  it('filters by role and keeps the total consistent with the page', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), { role: 'user', state: 'all', limit: 20, offset: 0 });

    expect(result.users.map((user) => user.id)).toEqual(['luis', 'marta']);
    expect(result.total).toBe(2);
    expect(result.active_total).toBe(1);
  });

  it('defaults to active profiles when state is omitted', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), { limit: 20, offset: 0 });

    expect(result.users.map((user) => user.id)).toEqual(['root', 'ana', 'luis']);
    expect(result.total).toBe(3);
    expect(result.active_total).toBe(3);
  });

  it('includes deactivated profiles only with state=all', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), { state: 'all', limit: 20, offset: 0 });

    expect(result.users.map((user) => user.id)).toEqual(['root', 'ana', 'luis', 'marta']);
    expect(result.total).toBe(4);
    expect(result.active_total).toBe(3);
  });

  it('filters by state without hiding the active total of the search', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), { state: 'deactivated', limit: 20, offset: 0 });

    expect(result.users.map((user) => user.id)).toEqual(['marta']);
    expect(result.total).toBe(1);
    expect(result.active_total).toBe(3);
  });

  it('combines q, role and state with pagination and the correct total', async () => {
    const { deps } = makeDeps([
      profile('u1', { role: 'user', display_name: 'Ana Uno', created_at: '2026-01-01T00:00:00.000Z' }),
      profile('u2', { role: 'user', display_name: 'Ana Dos', created_at: '2026-01-02T00:00:00.000Z' }),
      profile('u3', { role: 'admin', display_name: 'Ana Admin', created_at: '2026-01-03T00:00:00.000Z' }),
      profile('u4', {
        role: 'user',
        display_name: 'Ana Off',
        created_at: '2026-01-04T00:00:00.000Z',
        deactivated_at: '2026-02-01T00:00:00.000Z',
      }),
    ]);

    const result = await listUsers(deps, session('root', 'super_admin'), {
      q: 'ana',
      role: 'user',
      state: 'active',
      limit: 1,
      offset: 1,
    });

    expect(result.users.map((user) => user.id)).toEqual(['u2']);
    expect(result.total).toBe(2);
    expect(result.active_total).toBe(2);
  });
});

describe('listUsers — categories', () => {
  const PEOPLE = [
    profile('ana', { role: 'admin', display_name: 'Ana', created_at: '2026-01-02T00:00:00.000Z' }),
    profile('luis', { role: 'user', display_name: 'Luis', created_at: '2026-01-03T00:00:00.000Z' }),
    profile('marta', {
      role: 'user',
      display_name: 'Marta',
      created_at: '2026-01-04T00:00:00.000Z',
      deactivated_at: '2026-02-01T00:00:00.000Z',
    }),
  ];
  const MEMBERSHIPS: Record<string, CategoryLink[]> = {
    ana: [
      { id: 'zeta', name: 'Zeta' },
      { id: 'alpha', name: 'Alpha' },
    ],
    luis: [{ id: 'alpha', name: 'Alpha' }],
    marta: [{ id: 'beta', name: 'Beta' }],
  };

  it('returns every category of each user ordered by name', async () => {
    const { deps } = makeDeps(PEOPLE, MEMBERSHIPS);

    const result = await listUsers(deps, session('root', 'super_admin'), { state: 'all', limit: 20, offset: 0 });

    expect(result.users.map((user) => user.id)).toEqual(['ana', 'luis', 'marta']);
    expect(result.users[0]?.categories).toEqual([
      { id: 'alpha', name: 'Alpha' },
      { id: 'zeta', name: 'Zeta' },
    ]);
    expect(result.users[1]?.categories).toEqual([{ id: 'alpha', name: 'Alpha' }]);
  });

  it('returns an empty array for a user without categories', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), { state: 'all', limit: 20, offset: 0 });

    expect(result.users.every((user) => user.categories.length === 0)).toBe(true);
  });

  it('filters to the members of a category and keeps total and active_total consistent', async () => {
    const { deps } = makeDeps(PEOPLE, MEMBERSHIPS);

    const allStates = await listUsers(deps, session('root', 'super_admin'), {
      category: 'alpha',
      state: 'all',
      limit: 20,
      offset: 0,
    });

    expect(allStates.users.map((user) => user.id)).toEqual(['ana', 'luis']);
    expect(allStates.total).toBe(2);
    expect(allStates.active_total).toBe(2);

    const active = await listUsers(deps, session('root', 'super_admin'), { category: 'beta', limit: 20, offset: 0 });

    expect(active.users).toEqual([]);
    expect(active.total).toBe(0);
    expect(active.active_total).toBe(0);
  });

  it('combines the category with q, role and state', async () => {
    const { deps } = makeDeps(PEOPLE, MEMBERSHIPS);

    const result = await listUsers(deps, session('root', 'super_admin'), {
      q: 'ana',
      role: 'admin',
      state: 'active',
      category: 'alpha',
      limit: 20,
      offset: 0,
    });

    expect(result.users.map((user) => user.id)).toEqual(['ana']);
    expect(result.total).toBe(1);
    expect(result.active_total).toBe(1);
  });
});

describe('listUsers — email search', () => {
  const PEOPLE = [
    profile('root', { role: 'super_admin', display_name: 'Root', email: 'root@example.test' }),
    profile('ana', { display_name: 'Ana', email: 'ana.secret@example.test' }),
  ];
  const FILTERS = { state: 'all' as const, limit: 20, offset: 0 };

  it('lets a super_admin find a member by email', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), {
      ...FILTERS,
      q: 'ana.secret@example.test',
    });

    expect(result.users.map((user) => user.id)).toEqual(['ana']);
    expect(result.total).toBe(1);
  });

  it('does not turn q into an email oracle for a delegated key', async () => {
    const { deps } = makeDeps(PEOPLE);
    const delegated: Caller = {
      kind: 'delegated',
      keyId: 'k1',
      scopes: ['users:read'],
      roleCap: 'user',
      userId: 'ana',
    };

    const byEmail = await listUsers(deps, delegated, {
      ...FILTERS,
      q: 'ana.secret@example.test',
    });
    expect(byEmail.users).toEqual([]);
    expect(byEmail.total).toBe(0);

    const byName = await listUsers(deps, delegated, { ...FILTERS, q: 'Ana' });
    expect(byName.users.map((user) => user.id)).toEqual(['ana']);
  });

  it('does not turn q into an email oracle for a service key', async () => {
    const { deps } = makeDeps(PEOPLE);
    const service: Caller = {
      kind: 'service',
      keyId: 'k1',
      scopes: ['users:read'],
      roleCap: 'admin',
    };

    const result = await listUsers(deps, service, {
      ...FILTERS,
      q: 'ana.secret@example.test',
    });

    expect(result.users).toEqual([]);
    expect(result.total).toBe(0);
  });
});

describe('listUsers — invited_by', () => {
  const PEOPLE = [
    profile('root', { role: 'super_admin' }),
    profile('ana', { role: 'user', invite_level: 1 }),
    profile('luis', { role: 'user', invite_level: 2, invited_by: 'ana', created_at: '2026-01-02T00:00:00.000Z' }),
    profile('marta', { role: 'user', invite_level: 2, invited_by: 'ana', created_at: '2026-01-03T00:00:00.000Z' }),
    profile('pablo', { role: 'user', invite_level: 3, invited_by: 'luis', created_at: '2026-01-04T00:00:00.000Z' }),
  ];

  it('lists only the direct invitees of a member', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), {
      invited_by: 'ana',
      state: 'all',
      limit: 20,
      offset: 0,
    });

    expect(result.users.map((user) => user.id)).toEqual(['luis', 'marta']);
    expect(result.total).toBe(2);
    expect(result.active_total).toBe(2);
  });

  it('paginates the invitees and keeps the total of the whole subtree page', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), {
      invited_by: 'ana',
      limit: 1,
      offset: 0,
    });

    expect(result.users.map((user) => user.id)).toEqual(['luis']);
    expect(result.total).toBe(2);
  });

  it('combines the inviter with the member level column', async () => {
    const { deps } = makeDeps(PEOPLE);

    const result = await listUsers(deps, session('root', 'super_admin'), {
      invited_by: 'luis',
      state: 'all',
      limit: 20,
      offset: 0,
    });

    expect(result.users).toHaveLength(1);
    expect(result.users[0]?.invitation_level).toBe(3);
  });
});

describe('getUser', () => {
  it('returns the categories of the profile', async () => {
    const { deps } = makeDeps(
      [profile('ana')],
      {
        ana: [
          { id: 'beta', name: 'Beta' },
          { id: 'alpha', name: 'Alpha' },
        ],
      },
    );

    const user = await getUser(deps, 'ana');

    expect(user.categories).toEqual([
      { id: 'alpha', name: 'Alpha' },
      { id: 'beta', name: 'Beta' },
    ]);
  });

  it('answers not_found for a missing profile', async () => {
    const { deps } = makeDeps([profile('ana')]);

    await expect(getUser(deps, 'missing')).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('listUserModules', () => {
  type ModuleGrant = {
    user: string;
    key: string;
    name: string;
    state?: 'installed' | 'active' | 'disabled';
    revoked?: boolean;
  };

  /** Joins profiles, live grants and installed/active modules like the SQL does. */
  function modulesDeps(profiles: string[], grants: ModuleGrant[]): UsersDeps {
    return {
      db: {
        query: async (sql: string, params: unknown[] = []) => {
          if (!sql.startsWith('select m.key, m.name')) throw new Error(`unexpected SQL: ${sql}`);
          const [id, ownId] = params as [string, string | null];
          if (!profiles.includes(id) || (ownId !== null && ownId !== id)) return { rows: [] };
          const live = grants
            .filter((grant) => grant.user === id && grant.revoked !== true)
            .filter((grant) => (grant.state ?? 'active') !== 'disabled')
            .map((grant) => ({ key: grant.key, name: grant.name }))
            .sort((a, b) => a.name.localeCompare(b.name));
          return { rows: live.length > 0 ? live : [{ key: null, name: null }] };
        },
      },
    };
  }

  const ADMIN = session('root', 'admin');

  it('returns the live modules ordered by name', async () => {
    const deps = modulesDeps(['ana'], [
      { user: 'ana', key: 'recetas', name: 'Recetas' },
      { user: 'ana', key: 'compras', name: 'Compras' },
    ]);

    await expect(listUserModules(deps, ADMIN, 'ana')).resolves.toEqual([
      { key: 'compras', name: 'Compras' },
      { key: 'recetas', name: 'Recetas' },
    ]);
  });

  it('skips revoked grants and modules that are not installed/active', async () => {
    const deps = modulesDeps(['ana'], [
      { user: 'ana', key: 'recetas', name: 'Recetas' },
      { user: 'ana', key: 'old', name: 'Old', revoked: true },
      { user: 'ana', key: 'off', name: 'Off', state: 'disabled' },
      { user: 'ana', key: 'fresh', name: 'Fresh', state: 'installed' },
    ]);

    await expect(listUserModules(deps, ADMIN, 'ana')).resolves.toEqual([
      { key: 'fresh', name: 'Fresh' },
      { key: 'recetas', name: 'Recetas' },
    ]);
  });

  it('returns an empty list for a profile without modules', async () => {
    const deps = modulesDeps(['ana'], []);

    await expect(listUserModules(deps, ADMIN, 'ana')).resolves.toEqual([]);
  });

  it('hides another profile from a delegated caller as not_found', async () => {
    const deps = modulesDeps(['ana', 'luis'], [
      { user: 'luis', key: 'recetas', name: 'Recetas' },
    ]);
    const delegated: Caller = {
      kind: 'delegated',
      keyId: 'k1',
      scopes: ['users:read'],
      roleCap: 'user',
      userId: 'ana',
    };

    await expect(listUserModules(deps, delegated, 'luis')).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('answers not_found for a missing profile', async () => {
    const deps = modulesDeps(['ana'], []);

    await expect(listUserModules(deps, ADMIN, 'missing')).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('purgeUser', () => {
  const ROOT = profile('root', { role: 'super_admin', created_at: '2025-01-01T00:00:00.000Z' });
  const OFF = profile('off', { role: 'user', deactivated_at: '2026-02-01T00:00:00.000Z' });

  it('deletes a deactivated member and nulls every blocking reference', async () => {
    const { deps, profiles, query } = makeDeps([ROOT, OFF]);

    await purgeUser(deps, session('root', 'super_admin'), 'off');

    expect(profiles.has('off')).toBe(false);
    const statements = query.mock.calls.map(([sql]) => String(sql));
    for (const table of [
      'public.settings',
      'public.api_keys',
      'public.invitations',
      'public.translations',
      'public.user_categories',
      'public.user_modules',
      'public.user_category_modules',
    ]) {
      expect(statements.some((sql) => sql.includes(`update ${table} set`))).toBe(true);
    }
    expect(statements.some((sql) => sql.startsWith('delete from auth.users'))).toBe(true);
    const attributeWrites = query.mock.calls.filter(([sql]) =>
      String(sql).startsWith('update public.'),
    );
    expect(attributeWrites.every(([, params]) => (params as unknown[])[0] === 'off')).toBe(true);
  });

  it('runs the module pre-purge hooks before deleting auth.users and rolls back their failure', async () => {
    const { deps, profiles, query } = makeDeps([ROOT, OFF]);
    let deleteBeforeHook = true;
    let profileVisible = false;
    const prePurge = vi.fn(async (_db: QueryClient, userId: string) => {
      profileVisible = profiles.has(userId);
      deleteBeforeHook = query.mock.calls.some(([sql]) =>
        String(sql).startsWith('delete from auth.users'),
      );
    });

    await purgeUser({ ...deps, prePurge }, session('root', 'super_admin'), 'off');

    expect(prePurge).toHaveBeenCalledWith(expect.anything(), 'off');
    expect(prePurge).toHaveBeenCalledTimes(1);
    expect(profileVisible).toBe(true);
    expect(deleteBeforeHook).toBe(false);
    expect(profiles.has('off')).toBe(false);
  });

  it('does not delete auth.users when the pre-purge hook fails', async () => {
    const { deps, profiles, query } = makeDeps([ROOT, OFF]);

    await expect(
      purgeUser(
        {
          ...deps,
          prePurge: async () => {
            throw new Error('module cleanup failed');
          },
        },
        session('root', 'super_admin'),
        'off',
      ),
    ).rejects.toThrow('module cleanup failed');

    expect(profiles.has('off')).toBe(true);
    expect(
      query.mock.calls.some(([sql]) => String(sql).startsWith('delete from auth.users')),
    ).toBe(false);
  });

  it('refuses an active member: it must be deactivated first', async () => {
    const { deps, profiles, query } = makeDeps([ROOT, profile('active', { role: 'user' })]);

    await expect(purgeUser(deps, session('root', 'super_admin'), 'active')).rejects.toMatchObject({
      code: 'conflict',
      message: 'Deactivate the member before deleting it',
    });
    expect(profiles.has('active')).toBe(true);
    expect(query.mock.calls.some(([sql]) => String(sql).startsWith('delete from auth.users'))).toBe(
      false,
    );
  });

  it('protects the caller’s own account', async () => {
    const { deps, profiles } = makeDeps([
      ROOT,
      profile('self', { role: 'super_admin', deactivated_at: '2026-02-01T00:00:00.000Z' }),
    ]);

    await expect(purgeUser(deps, session('self', 'super_admin'), 'self')).rejects.toMatchObject({
      code: 'conflict',
      message: 'You cannot delete your own account',
    });
    expect(profiles.has('self')).toBe(true);
  });

  it('protects the root even when it is deactivated', async () => {
    const { deps, profiles } = makeDeps([
      profile('root', {
        role: 'super_admin',
        created_at: '2025-01-01T00:00:00.000Z',
        deactivated_at: '2026-02-01T00:00:00.000Z',
      }),
      profile('other', { role: 'super_admin' }),
    ]);

    await expect(purgeUser(deps, session('other', 'super_admin'), 'root')).rejects.toMatchObject({
      code: 'conflict',
      message: 'The root user cannot be deleted',
    });
    expect(profiles.has('root')).toBe(true);
  });

  it('protects the last active super_admin', async () => {
    const { deps, profiles } = makeDeps([
      ROOT,
      profile('only', {
        role: 'super_admin',
        deactivated_at: '2026-02-01T00:00:00.000Z',
      }),
    ]);

    await expect(purgeUser(deps, session('root', 'super_admin'), 'only')).rejects.toMatchObject({
      code: 'conflict',
      message: 'The instance needs at least one active super_admin',
    });
    expect(profiles.has('only')).toBe(true);
  });

  it('answers not_found for a missing profile', async () => {
    const { deps } = makeDeps([ROOT]);

    await expect(purgeUser(deps, session('root', 'super_admin'), 'missing')).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('rejects a caller that is not a session super_admin', async () => {
    const { deps, profiles } = makeDeps([ROOT, OFF]);

    await expect(purgeUser(deps, session('admin', 'admin'), 'off')).rejects.toMatchObject({
      code: 'insufficient_scope',
    });
    await expect(
      purgeUser(deps, { kind: 'service', keyId: 'k1', scopes: [], roleCap: 'super_admin' }, 'off'),
    ).rejects.toMatchObject({ code: 'insufficient_scope' });
    expect(profiles.has('off')).toBe(true);
  });
});
