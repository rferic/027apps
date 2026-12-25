-- Dates 1.6.0 — explicit per-user, per-event Google Calendar opt-in (item 238).
--
-- Connecting Google Calendar no longer pushes every event the user created.
-- A user explicitly selects an event (as creator or participant with a
-- `user_id`) and one of their writable calendars; the selection is per user,
-- so several users can sync the same shared event to their own Google
-- accounts and calendars. The link table keeps the Google event metadata and
-- its deletion tombstone; a selection without an active link is pending.
--
-- `state` is `selected` while the selection is wanted and `error` when the
-- last push of that selection failed (`last_error` keeps the bounded code);
-- the next successful sync returns it to `selected`.
--
-- Existing 1.5.0 active links are backfilled as selections on the same
-- calendar so already-synced events keep syncing; tombstoned links
-- (`deleted_at` set) stay tombstones without a selection. Profile foreign keys
-- follow D16 (`on delete set null`).

create table dates_google_event_selections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  event_id uuid not null references dates_events(id) on delete cascade,
  calendar_id text not null check (length(btrim(calendar_id)) between 1 and 512),
  calendar_summary text check (
    calendar_summary is null or length(btrim(calendar_summary)) between 1 and 256
  ),
  state text not null default 'selected' check (state in ('selected', 'error')),
  last_error text check (
    last_error is null or length(btrim(last_error)) between 1 and 500
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index dates_google_event_selections_user_event
  on dates_google_event_selections (user_id, event_id);
create index dates_google_event_selections_event
  on dates_google_event_selections (event_id);
create index dates_google_event_selections_user_calendar
  on dates_google_event_selections (user_id, calendar_id);

alter table dates_google_event_selections enable row level security;

create policy dates_google_event_selections_read on dates_google_event_selections
  for select to authenticated
  using (user_id = public.core_current_user_id());

-- Backfill: every active (non-tombstoned) 1.5.0 link becomes an explicit
-- selection for its owner on the same calendar. Tombstoned links are left as
-- tombstones; rows without a profile are skipped (user_id is nullable).
insert into dates_google_event_selections
  (user_id, event_id, calendar_id, calendar_summary, state, created_at, updated_at)
select l.user_id,
       l.event_id,
       l.calendar_id,
       case when c.calendar_id = l.calendar_id then c.calendar_summary else null end,
       'selected',
       l.created_at,
       l.updated_at
  from dates_google_links l
  join dates_events e on e.id = l.event_id
  left join dates_google_connections c on c.user_id = l.user_id
 where l.user_id is not null
   and l.deleted_at is null;
