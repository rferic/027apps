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

-- Job tick (spec §8.3): materialize today's expected takes, expire pending
-- takes past the grace window and emit the routines.take notices for the PWA.
-- One transaction, idempotent on repeat, batch capped at 400 notices counting
-- recipients. Settings arrive in app.module_settings; the fallback is 60 min.
create function job_tick() returns jsonb
language plpgsql
as $$
declare
  raw_settings text;
  settings jsonb := '{}'::jsonb;
  missed_after int := 60;
  due record;
  uid uuid;
  recipients uuid[];
  claimed_notices int := 0;
  max_notices constant int := 400;
  notices jsonb := '[]'::jsonb;
begin
  raw_settings := current_setting('app.module_settings', true);
  if raw_settings is not null and raw_settings <> '' then
    begin
      settings := raw_settings::jsonb;
    exception when others then
      settings := '{}'::jsonb;
    end;
  end if;
  if coalesce(settings ->> 'routines.missed_after_minutes', '') ~ '^[0-9]{1,3}$' then
    missed_after := (settings ->> 'routines.missed_after_minutes')::int;
  end if;
  if missed_after < 30 or missed_after > 240 then
    missed_after := 60;
  end if;

  -- 1. Materialize today's expected takes for every active routine.
  insert into module_routines.routine_occurrences
    (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
  select r.id,
         d.local_date,
         t.time_of_day,
         module_routines.routine_scheduled_at(d.local_date, t.time_of_day, r.tz),
         'pending'
    from module_routines.routines r
    join module_routines.routine_times t on t.routine_id = r.id
    cross join lateral (
      select (now() at time zone r.tz)::date as local_date
    ) d
   where r.paused_at is null
     and r.start_date <= d.local_date
     and (r.end_date is null or d.local_date <= r.end_date)
     and extract(isodow from d.local_date)::smallint = any(r.weekdays)
     and exists (
       select 1 from module_routines.routine_participants p
        where p.routine_id = r.id
          and p.user_id is not null
     )
  on conflict (routine_id, occurrence_date, scheduled_time) do nothing;

  -- 2. Expire pending takes whose grace window passed, auditing each one.
  with expired as (
    update module_routines.routine_occurrences
       set state = 'missed',
           resolved_at = scheduled_at + make_interval(mins => missed_after),
           resolved_by = null,
           updated_at = now()
     where state = 'pending'
       and scheduled_at + make_interval(mins => missed_after) <= now()
    returning id, routine_id, occurrence_date, scheduled_time
  )
  insert into module_routines.routine_history
    (routine_id, occurrence_id, occurrence_date, scheduled_time,
     from_state, to_state, actor_id, source, note)
  select routine_id, id, occurrence_date, scheduled_time,
         null, 'missed', null, 'auto_missed', null
    from expired;

  -- 3. Emit the PWA take notice for occurrences due in this 5-minute tick.
  for due in
    select o.id,
           o.routine_id,
           o.occurrence_date,
           o.scheduled_time,
           o.scheduled_at,
           r.title,
           r.category,
           r.default_alarm_mode
      from module_routines.routine_occurrences o
      join module_routines.routines r on r.id = o.routine_id
     where o.state = 'pending'
       and o.take_notified_at is null
       and o.scheduled_at <= now()
       and o.scheduled_at >= now() - interval '5 minutes'
       and r.paused_at is null
     order by o.scheduled_at asc, o.id asc
  loop
    recipients := array(
      select distinct p.user_id
        from module_routines.routine_participants p
       where p.routine_id = due.routine_id
         and p.user_id is not null
         and (
           case
             when p.alarm_mode = 'inherit' then due.default_alarm_mode
             else p.alarm_mode
           end
         ) <> 'none'
       order by p.user_id
    );

    if claimed_notices + coalesce(array_length(recipients, 1), 0) > max_notices then
      exit;
    end if;

    update module_routines.routine_occurrences
       set take_notified_at = now(),
           updated_at = now()
     where id = due.id and take_notified_at is null;

    foreach uid in array recipients loop
      notices := notices || jsonb_build_object(
        'type', 'routines.take',
        'target', 'user',
        'subject_id', uid,
        'resource', jsonb_build_object(
          'routine_id', due.routine_id,
          'title', due.title,
          'time', to_char(due.scheduled_time, 'HH24:MI'),
          'date', to_char(due.occurrence_date, 'YYYY-MM-DD'),
          'scheduled_at', to_char(due.scheduled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'category', due.category
        ),
        'notify', jsonb_build_array('push')
      );
      claimed_notices := claimed_notices + 1;
    end loop;
  end loop;

  return jsonb_build_object('notices', notices);
end;
$$;

-- Dashboard widget resolvers: (user_id uuid) returns jsonb. All filter by the
-- user's participation, exclude paused routines and finished ones (end_date
-- already passed), and fall back to a safe empty payload.
create function widget_next(user_id uuid) returns jsonb
language sql
stable
as $$
  with mine as (
    select r.id, r.title, r.tz, r.start_date, r.end_date, r.weekdays
      from module_routines.routines r
      join module_routines.routine_participants p on p.routine_id = r.id and p.user_id = $1
     where r.paused_at is null
  ),
  candidates as (
    select m.title,
           module_routines.routine_scheduled_at(d.local_date, t.time_of_day, m.tz) as scheduled_at
      from mine m
      join module_routines.routine_times t on t.routine_id = m.id
      cross join lateral (
        select gs::date as local_date
          from generate_series(
            greatest((now() at time zone m.tz)::date, m.start_date),
            greatest((now() at time zone m.tz)::date, m.start_date) + interval '6 days',
            interval '1 day'
          ) gs
      ) d
     where (m.end_date is null or d.local_date <= m.end_date)
       and extract(isodow from d.local_date)::smallint = any(m.weekdays)
  ),
  next_take as (
    select title, scheduled_at
      from candidates
     where scheduled_at >= now()
     order by scheduled_at asc, title asc
     limit 1
  )
  select case
    when exists (select 1 from next_take) then
      jsonb_build_object(
        'value', (select greatest(ceil(extract(epoch from (scheduled_at - now())) / 60), 0)::int from next_take),
        'label', 'Next routine',
        'detail', '{title}',
        'params', jsonb_build_object('title', (select title from next_take))
      )
    else
      jsonb_build_object('value', 0, 'label', 'Next routine')
  end;
$$;

create function widget_pending(user_id uuid) returns jsonb
language sql
stable
as $$
  with mine as (
    select r.id, r.title, r.tz, r.start_date, r.end_date, r.weekdays
      from module_routines.routines r
      join module_routines.routine_participants p on p.routine_id = r.id and p.user_id = $1
     where r.paused_at is null
  ),
  expected as (
    select m.id as routine_id,
           m.title,
           d.local_date,
           t.time_of_day,
           module_routines.routine_scheduled_at(d.local_date, t.time_of_day, m.tz) as scheduled_at
      from mine m
      join module_routines.routine_times t on t.routine_id = m.id
      cross join lateral (
        select (now() at time zone m.tz)::date as local_date
      ) d
     where m.start_date <= d.local_date
       and (m.end_date is null or d.local_date <= m.end_date)
       and extract(isodow from d.local_date)::smallint = any(m.weekdays)
  ),
  pending as (
    select e.title, e.scheduled_at
      from expected e
      left join module_routines.routine_occurrences o
        on o.routine_id = e.routine_id
       and o.occurrence_date = e.local_date
       and o.scheduled_time = e.time_of_day
     where o.id is null or o.state = 'pending'
  ),
  next_pending as (
    select title from pending order by scheduled_at asc, title asc limit 1
  )
  select case
    when exists (select 1 from next_pending) then
      jsonb_build_object(
        'value', (select count(*)::int from pending),
        'label', 'Pending today',
        'detail', 'Next: {title}',
        'params', jsonb_build_object('title', (select title from next_pending))
      )
    else
      jsonb_build_object('value', 0, 'label', 'Pending today')
  end;
$$;

create function widget_next_app(user_id uuid) returns jsonb
language sql
stable
as $$
  select module_routines.widget_next(user_id);
$$;

create function widget_today_app(user_id uuid) returns jsonb
language sql
stable
as $$
  select module_routines.widget_pending(user_id);
$$;

alter table routines enable row level security;
alter table routine_times enable row level security;
alter table routine_participants enable row level security;
alter table routine_occurrences enable row level security;
alter table routine_person_states enable row level security;
alter table routine_history enable row level security;
