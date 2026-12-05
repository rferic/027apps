-- Sprint 20, task 01: backup runs and their governed configuration.
--
-- The heavy work runs in GitHub Actions (Vercel has no pg_dump, restic nor
-- psql). This table is the shared state: the cron claims a run, the job
-- finishes it, and the panel reads it. Only the door writes; authenticated
-- gets SELECT for admins through RLS, with an explicit ACL because default
-- privileges grant more than SELECT on a new table (same as 0040).

create table public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('schedule', 'manual', 'drill', 'restore')),
  status text not null check (status in ('running', 'success', 'failed')),
  claimed_at timestamptz not null,
  finished_at timestamptz,
  requested_by uuid references auth.users (id) on delete set null,
  snapshot_id text,
  size_bytes bigint,
  duration_ms int,
  schema_version bigint,
  retention jsonb,
  target_url_encrypted text,
  target_counts jsonb,
  source_counts jsonb,
  error text,
  created_at timestamptz not null default now()
);

create index backup_runs_recent_idx on public.backup_runs (claimed_at desc);

-- One running run at a time, instance-wide: two concurrent ticks resolve to
-- one claim, and a crashed run blocks the next only until it is marked stale.
create unique index backup_runs_one_running_idx on public.backup_runs (status)
  where status = 'running';

alter table public.backup_runs enable row level security;

revoke all on public.backup_runs from anon, authenticated;
grant select on public.backup_runs to authenticated;
-- The server connects as service_role: explicit, because default privileges
-- are not guaranteed in every environment (CI runs `supabase db reset`).
grant all on public.backup_runs to service_role;

create policy "backup_runs_select_admin" on public.backup_runs
  for select to authenticated using (public.core_is_admin());

-- Configuration lives in the settings catalog so it inherits validation,
-- audit and the panel form. Seeds here and in packages/core/src/settings/
-- catalog.ts must match exactly; the db-tests sync check enforces it.

insert into public.settings_categories (category_key, label, help, icon, sort_order, source) values
  ('backups', 'Backups', 'Scheduled logical backups and their retention.', 'server', 70, 'core')
on conflict (category_key) do nothing;

insert into public.settings
  (category_key, key, label, help, value, is_secret, is_public, mcp_access, sort_order)
values
  ('instance', 'instance.maintenance_mode', 'Maintenance mode',
   'Blocks writes with 503 while a restore or a destructive migration runs.',
   'false', false, false, 'none', 40),
  ('backups', 'backups.enabled', 'Backups enabled',
   'Run the scheduled logical backup.',
   'true', false, false, 'none', 10),
  ('backups', 'backups.every', 'Frequency',
   'How often the scheduled backup runs. Hourly keeps the loss window at one hour.',
   '"hourly"', false, false, 'none', 20),
  ('backups', 'backups.hour', 'Slot hour',
   'Hour of the day for daily and weekly backups, in the instance timezone.',
   '3', false, false, 'none', 30),
  ('backups', 'backups.retention', 'Retention',
   'Snapshot policy restic keeps: short, standard, long or last-n.',
   '"standard"', false, false, 'none', 40),
  ('backups', 'backups.keep_last', 'Snapshots to keep',
   'Only for the last-n retention: how many snapshots restic keeps.',
   '5', false, false, 'none', 50),
  ('backups', 'backups.drill_stale_days', 'Drill staleness (days)',
   'Warn when the last successful restore drill is older than this.',
   '90', false, false, 'none', 60)
on conflict (category_key, key) do nothing;
