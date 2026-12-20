-- Events 1.0.0 — family events foundation (sprint 27, spec §5.2).
--
-- An event has one of three exclusive time shapes: all-day (`all_day = true`
-- with `starts_on` and optional `ends_on`), a single timed instant
-- (`all_day = false`, `starts_at`, no `ends_at`) or a timed range
-- (`starts_at` with `ends_at > starts_at`). An all-day event stores its
-- derived 09:00 anchor of `tz` in `starts_at`; `starts_on` is its calendar
-- date and never a disguised time.
--
-- The audience is the creator (`created_by`) and the participants with a
-- `user_id`; a free-text participant grants no access. The API writes with
-- `service_role`, so RLS is the second lock and grants only SELECT to
-- `authenticated` through `events_my_events`. There is no direct write policy.
--
-- Every foreign key to profiles is `on delete set null` (D16).
-- Source projections and dismissal arrive in 1.1.0.

create table events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  kind text not null check (kind in ('birthday','anniversary','reminder','source')),
  recurrence text not null default 'none' check (recurrence in ('none','yearly')),
  all_day boolean not null default false,
  starts_on date,
  ends_on date,
  starts_at timestamptz not null,
  ends_at timestamptz,
  tz text not null check (length(btrim(tz)) between 1 and 64),
  notes text check (notes is null or length(btrim(notes)) between 1 and 2000),
  reminder_spec jsonb not null default '[]'::jsonb check (jsonb_typeof(reminder_spec) = 'array'),
  created_by uuid references public.profiles(id) on delete set null,
  last_edited_by uuid references public.profiles(id) on delete set null,
  last_edited_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- all_day and starts_on go together: all-day has a calendar date, timed does not.
  constraint events_time_all_day_date check (all_day = (starts_on is not null)),
  -- An all-day range exists only with all_day and ends on the same day or later.
  constraint events_time_ends_on check (ends_on is null or (all_day and ends_on >= starts_on)),
  -- A timed range exists only without all_day and ends strictly after the start.
  constraint events_time_ends_at check (ends_at is null or (not all_day and ends_at > starts_at)),
  -- A yearly event is always all-day.
  constraint events_recurrence_all_day check (recurrence = 'none' or all_day),
  -- Only birthdays and anniversaries repeat yearly.
  constraint events_recurrence_kind check (recurrence = 'none' or kind in ('birthday','anniversary')),
  constraint events_kind_recurrence check (kind not in ('birthday','anniversary') or recurrence = 'yearly')
);

create index events_owner on events (created_by, starts_at) where archived_at is null;
create index events_owner_days on events (created_by, starts_on) where all_day and archived_at is null;
create index events_starts_at on events (starts_at) where archived_at is null;
create index events_yearly on events (starts_at) where recurrence = 'yearly';

create table event_participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  user_id uuid references public.profiles(id) on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index event_participants_event on event_participants (event_id, sort_order);
create index event_participants_user on event_participants (user_id) where user_id is not null;

create table event_reminders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  value int not null check (value between 1 and 365),
  unit text not null check (unit in ('hours','days')),
  occurrence_at timestamptz not null,
  remind_at timestamptz not null check (remind_at <= occurrence_at),
  state text not null default 'scheduled' check (state in ('scheduled','sent','cancelled','skipped')),
  sent_at timestamptz,
  reason_code text check (reason_code in ('date_changed','spec_changed','archived','dismissed','no_recipients','late')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_reminders_sent_at check (state <> 'sent' or sent_at is not null)
);

-- One live row (scheduled or sent) per offset and occurrence. Cancelled rows
-- never collide, so a date returning to a previous value can re-arm.
create unique index event_reminders_once on event_reminders (event_id, value, unit, occurrence_at) where state <> 'cancelled';
create index event_reminders_due on event_reminders (remind_at) where state = 'scheduled';
create index event_reminders_event on event_reminders (event_id, occurrence_at);

-- The audience view: the policy cannot query the table it protects without
-- recursing, so the installer-owned view filters by the caller instead.
create view events_my_events as
  select e.id as event_id
    from events e
   where e.created_by = public.core_current_user_id()
     and e.archived_at is null
  union
  select p.event_id
    from event_participants p
    join events e on e.id = p.event_id
   where p.user_id = public.core_current_user_id()
     and e.archived_at is null;

alter table events enable row level security;
alter table event_participants enable row level security;
alter table event_reminders enable row level security;

create policy events_read on events
  for select to authenticated
  using (id in (select event_id from events_my_events));

create policy event_participants_read on event_participants
  for select to authenticated
  using (event_id in (select event_id from events_my_events));

create policy event_reminders_read on event_reminders
  for select to authenticated
  using (event_id in (select event_id from events_my_events));
