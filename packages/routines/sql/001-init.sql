-- Routines 1.0.0 — routines schema (sprint 30, spec §5.2).
--
-- A routine defines one or more local times a day on ISO weekdays inside an
-- optional inclusive date range, with the instance timezone frozen at
-- creation. Each expected take is one occurrence identity
-- (routine_id, occurrence_date, scheduled_time); its global state is shared by
-- every participant and the personal snooze/dismiss state lives apart. The
-- history is append-only and disappears with the routine through cascades.
--
-- Access is service-only: row level security is enabled on every table with
-- no policy for authenticated or anon. The API gate and the module service are
-- the only readers and writers; this is the second lock against a direct anon
-- key request.
--
-- Every foreign key to profiles is on delete set null. The job and widget
-- functions keep their final signatures in 1.0.0; their bodies arrive in T04.

-- Valid ISO-8601 weekday list: 1 (Monday) through 7 (Sunday), 1 to 7 entries,
-- no duplicates. A table check cannot hold a subquery, so this immutable
-- helper backs the routines.weekdays check.
create function routine_weekdays_valid(days smallint[]) returns boolean
language sql
immutable
as $$
  select coalesce(
    days is not null
    and cardinality(days) between 1 and 7
    and not exists (
      select 1
        from unnest(days) as entry(value)
       where entry.value is null
          or entry.value < 1
          or entry.value > 7
    )
    and (
      select count(distinct entry.value)
        from unnest(days) as entry(value)
    ) = cardinality(days),
    false
  );
$$;

-- The UTC instant of a local calendar date and wall-clock time in an IANA
-- timezone, with the sprint 30 DST rules (spec §5.6):
-- - normal local time: its own offset;
-- - nonexistent local time (spring-forward gap): the first valid instant after
--   the jump, which is the transition instant;
-- - ambiguous local time (fall-back overlap): the first occurrence, the earlier
--   instant (the DST offset).
-- This mirrors the shared TS domain and the Kotlin rules in the Android app.
create function routine_scheduled_at(p_date date, p_time time, p_tz text)
returns timestamptz
language plpgsql
immutable
as $$
declare
  wall timestamp := p_date + p_time;
  probe timestamptz := (wall at time zone 'UTC');
  off_before interval :=
    ((probe - interval '1 day') at time zone p_tz)
    - ((probe - interval '1 day') at time zone 'UTC');
  off_after interval :=
    ((probe + interval '1 day') at time zone p_tz)
    - ((probe + interval '1 day') at time zone 'UTC');
  candidate_before timestamptz := ((wall - off_before) at time zone 'UTC');
  candidate_after timestamptz := ((wall - off_after) at time zone 'UTC');
  valid_before boolean := ((((wall - off_before) at time zone 'UTC') at time zone p_tz) = wall);
  valid_after boolean := ((((wall - off_after) at time zone 'UTC') at time zone p_tz) = wall);
  low timestamptz;
  high timestamptz;
  mid timestamptz;
  step int;
begin
  if p_date is null or p_time is null or p_tz is null then
    return null;
  end if;

  if valid_before and valid_after then
    -- Ambiguous wall time (overlap): the earlier instant is the first one.
    return least(candidate_before, candidate_after);
  elsif valid_before then
    return candidate_before;
  elsif valid_after then
    return candidate_after;
  end if;

  -- Nonexistent wall time (gap): find the transition instant, the first valid
  -- instant whose local wall clock is at or after the requested wall time.
  low := least(candidate_before, candidate_after);
  high := greatest(candidate_before, candidate_after);
  for step in 1..60 loop
    mid := low + ((high - low) / 2);
    if (mid at time zone p_tz) >= wall then
      high := mid;
    else
      low := mid;
    end if;
  end loop;
  return high;
end;
$$;

create table routines (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  category text not null check (category in (
    'medication', 'baby', 'hygiene', 'home', 'food', 'exercise', 'pets', 'other'
  )),
  notes text check (notes is null or length(notes) between 1 and 2000),
  start_date date not null,
  end_date date check (end_date is null or end_date >= start_date),
  weekdays smallint[] not null default '{1,2,3,4,5,6,7}'::smallint[]
    check (routine_weekdays_valid(weekdays)),
  tz text not null check (length(btrim(tz)) between 1 and 64),
  default_alarm_mode text not null default 'full_screen'
    check (default_alarm_mode in ('full_screen', 'notification', 'none')),
  sound_enabled boolean not null default true,
  vibrate_enabled boolean not null default true,
  paused_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  last_edited_by uuid references public.profiles(id) on delete set null,
  last_edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index routines_active on routines (paused_at, end_date) where paused_at is null;
create index routines_created_by on routines (created_by);

create table routine_times (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references routines(id) on delete cascade,
  time_of_day time not null
    check (extract(second from time_of_day) = 0)
    check (time_of_day between time '00:00' and time '23:59'),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (routine_id, time_of_day)
);

create index routine_times_order on routine_times (routine_id, sort_order);

create table routine_participants (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references routines(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  is_creator boolean not null default false,
  alarm_mode text not null default 'inherit'
    check (alarm_mode in ('inherit', 'full_screen', 'notification', 'none')),
  courtesy_push boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index routine_participants_routine_user
  on routine_participants (routine_id, user_id) where user_id is not null;
create unique index routine_participants_creator
  on routine_participants (routine_id) where is_creator;
create index routine_participants_user
  on routine_participants (user_id) where user_id is not null;

create table routine_occurrences (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references routines(id) on delete cascade,
  occurrence_date date not null,
  scheduled_time time not null
    check (extract(second from scheduled_time) = 0)
    check (scheduled_time between time '00:00' and time '23:59'),
  scheduled_at timestamptz not null,
  state text not null default 'pending'
    check (state in ('pending', 'done', 'skipped', 'missed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  take_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (routine_id, occurrence_date, scheduled_time),
  check ((state = 'pending') = (resolved_at is null)),
  check (state <> 'missed' or resolved_by is null)
);

create index routine_occurrences_history
  on routine_occurrences (routine_id, occurrence_date desc, scheduled_time desc);
create index routine_occurrences_due
  on routine_occurrences (scheduled_at) where state = 'pending';
create index routine_occurrences_notify
  on routine_occurrences (scheduled_at)
  where state = 'pending' and take_notified_at is null;

create table routine_person_states (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references routine_occurrences(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  snooze_count int not null default 0 check (snooze_count between 0 and 10),
  snoozed_until timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index routine_person_states_once
  on routine_person_states (occurrence_id, user_id) where user_id is not null;

create table routine_history (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references routines(id) on delete cascade,
  occurrence_id uuid references routine_occurrences(id) on delete cascade,
  occurrence_date date not null,
  scheduled_time time not null,
  from_state text check (from_state is null or from_state in ('done', 'skipped', 'missed')),
  to_state text not null check (to_state in ('done', 'skipped', 'missed')),
  actor_id uuid references public.profiles(id) on delete set null,
  source text not null check (source in ('manual', 'correction', 'auto_missed', 'late_sync')),
  note text check (note is null or length(note) between 1 and 280),
  created_at timestamptz not null default now()
);

create index routine_history_routine on routine_history (routine_id, created_at desc);

-- Job tick: materialize today, expire pending takes, notify due takes. The
-- signature is fixed in 1.0.0; T04 fills the body.
create function job_tick() returns jsonb
language sql
stable
as $$
  select jsonb_build_object('notices', '[]'::jsonb);
$$;

-- Dashboard widget resolvers: (user_id uuid) returns jsonb. Signatures fixed
-- in 1.0.0; T04 fills the per-user bodies.
create function widget_next(user_id uuid) returns jsonb
language sql
stable
as $$
  select jsonb_build_object('value', 0, 'label', 'Next routine');
$$;

create function widget_pending(user_id uuid) returns jsonb
language sql
stable
as $$
  select jsonb_build_object('value', 0, 'label', 'Pending today');
$$;

create function widget_next_app(user_id uuid) returns jsonb
language sql
stable
as $$
  select jsonb_build_object('value', 0, 'label', 'Next routine');
$$;

create function widget_today_app(user_id uuid) returns jsonb
language sql
stable
as $$
  select jsonb_build_object('value', 0, 'label', 'Pending today');
$$;

alter table routines enable row level security;
alter table routine_times enable row level security;
alter table routine_participants enable row level security;
alter table routine_occurrences enable row level security;
alter table routine_person_states enable row level security;
alter table routine_history enable row level security;
