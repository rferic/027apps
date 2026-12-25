import { describe, it, expect } from 'vitest';
import { withClient, query } from '../pg.js';

// The catalogue `anon` is allowed to read (0018). Anything else in `public` is
// either private or write-only through the Core.
const ANON_READABLE = [
  'currencies',
  'profiles',
  'rate_limit_counters',
  'settings',
  'settings_categories',
  'translations',
];

/**
 * Supabase's bootstrap grants ALL on every table in `public` to `anon` and
 * `authenticated` through default privileges. This test pins the explicit
 * matrix of 0018 so a CLI upgrade that brings those defaults back fails here
 * instead of silently widening the API surface.
 */
describe('privileges: functions', () => {
  const APP_SCHEMAS = `n.nspname = 'public' or n.nspname ~ '^module_[a-z0-9_]+$'`;

  it('no function in public or module schemas is executable by PUBLIC or anon', async () => {
    await withClient(async (c) => {
      const { rows } = await query(
        c,
        `select n.nspname as schema,
                p.proname,
                p.proacl is null as default_acl,
                exists (
                  select 1
                    from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where a.grantee = 0 and a.privilege_type = 'EXECUTE'
                ) as public_exec,
                has_function_privilege('anon', p.oid, 'execute') as anon_exec
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where ${APP_SCHEMAS}
          order by n.nspname, p.proname`,
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(
        rows
          .filter((r) => r.public_exec || r.anon_exec || r.default_acl)
          .map((r) => `${String(r.schema)}.${String(r.proname)}`),
      ).toEqual([]);
    });
  });

  it('a new function created by postgres in public inherits no client EXECUTE', async () => {
    await withClient(async (c) => {
      await query(c, 'BEGIN');
      try {
        await query(
          c,
          "create function public._privileges_probe() returns int language sql as 'select 1'",
        );
        const { rows } = await query(
          c,
          `select exists (
                    select 1
                      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'
                  ) as public_exec,
                  has_function_privilege('anon', 'public._privileges_probe()', 'execute') as anon_exec,
                  has_function_privilege('authenticated', 'public._privileges_probe()', 'execute') as auth_exec
             from pg_proc p
            where p.oid = 'public._privileges_probe()'::regprocedure`,
        );
        expect(rows[0]).toEqual({ public_exec: false, anon_exec: false, auth_exec: false });
      } finally {
        await query(c, 'ROLLBACK');
      }
    });
  });

  it('every SECURITY DEFINER function pins search_path and has no PUBLIC or anon EXECUTE', async () => {
    await withClient(async (c) => {
      const { rows } = await query(
        c,
        `select n.nspname as schema,
                p.proname,
                coalesce(array_to_string(p.proconfig, ','), '') as config,
                exists (
                  select 1
                    from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where a.grantee = 0 and a.privilege_type = 'EXECUTE'
                ) as public_exec,
                has_function_privilege('anon', p.oid, 'execute') as anon_exec
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where ${APP_SCHEMAS}
            and p.prosecdef
          order by n.nspname, p.proname`,
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const label = `${String(row.schema)}.${String(row.proname)}`;
        expect(String(row.config).split(',').some((entry) => entry.startsWith('search_path=')), label).toBe(true);
        expect(row.public_exec, label).toBe(false);
        expect(row.anon_exec, label).toBe(false);
      }
    });
  });
});

describe('privileges: public schema', () => {
  it('anon has no write privilege on any table in public', async () => {
    await withClient(async (c) => {
      const { rows } = await query(
        c,
        `select t.table_name,
                has_table_privilege('anon', format('public.%I', t.table_name), 'insert') as can_insert,
                has_table_privilege('anon', format('public.%I', t.table_name), 'update') as can_update,
                has_table_privilege('anon', format('public.%I', t.table_name), 'delete') as can_delete
           from information_schema.tables t
          where t.table_schema = 'public'
            and t.table_type = 'BASE TABLE'
          order by t.table_name`,
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.filter((r) => r.can_insert || r.can_update || r.can_delete).map((r) => r.table_name)).toEqual([]);

      // Column-level grants are a separate ACL entry: has_table_privilege misses them.
      const columns = await query(
        c,
        `select column_name
           from information_schema.column_privileges
          where table_schema = 'public'
            and grantee = 'anon'
            and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'REFERENCES')
          order by column_name`,
      );
      expect(columns.rows).toEqual([]);
    });
  });

  it('anon only reads the public catalogue', async () => {
    await withClient(async (c) => {
      const { rows } = await query(
        c,
        `select t.table_name,
                has_table_privilege('anon', format('public.%I', t.table_name), 'select') as can_select
           from information_schema.tables t
          where t.table_schema = 'public'
            and t.table_type = 'BASE TABLE'
          order by t.table_name`,
      );
      expect(rows.filter((r) => r.can_select).map((r) => r.table_name)).toEqual(ANON_READABLE);
    });
  });

  it('authenticated has no table-level UPDATE on profiles, only the preference columns', async () => {
    await withClient(async (c) => {
      const table = await query(
        c,
        `select has_table_privilege('authenticated', 'public.profiles', 'update') as can_update`,
      );
      expect(table.rows[0]).toEqual({ can_update: false });

      const columns = await query(
        c,
        `select column_name
           from information_schema.column_privileges
          where table_schema = 'public'
            and table_name = 'profiles'
            and grantee = 'authenticated'
            and privilege_type = 'UPDATE'
          order by column_name`,
      );
      expect(columns.rows.map((r) => r.column_name)).toEqual([
        'display_name',
        'locale',
        'theme',
        'timezone',
      ]);
    });
  });
});
