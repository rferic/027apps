-- Dates 1.5.0 — bidirectional Google Calendar sync (owner decision 232).
--
-- Adds the reserved `google` event kind (events imported from Google Calendar)
-- and the four sync tables:
--   * dates_google_connections: safe metadata of one user's connection, with
--     RLS SELECT own row and no write policy (the API writes as service_role;
--     tokens are never in this table);
--   * dates_google_credentials: encrypted refresh/access tokens, expiry, sync
--     token and the per-connection claim, with RLS enabled and NO policy, so
--     authenticated clients never read or write it;
--   * dates_google_oauth_states: single-use expiring OAuth state bound to a
--     user, service-only like credentials;
--   * dates_google_links: the 1:1 mapping between a Dates event and a Google
--     event per calendar, with a deletion tombstone; RLS SELECT own rows and
--     no write policy.
--
-- Only birthdays, anniversaries and events imported from Google may repeat
-- yearly; every other kind stays `none`. The catalogue and the Android/PWA
-- clients treat `google` like `source` (reserved, never selectable on create).

alter table dates_events
  drop constraint if exists dates_events_kind_check;

alter table dates_events
  add constraint dates_events_kind_check check (kind in (
    'birthday',
    'anniversary',
    'child',
    'wedding',
    'school',
    'extracurricular',
    'medical',
    'vaccine',
    'party',
    'trip',
    'sport',
    'paperwork',
    'bill',
    'car',
    'home',
    'reminder',
    'work',
    'other',
    'source',
    'google'
  ));

alter table dates_events
  drop constraint if exists dates_recurrence_kind;

alter table dates_events
  add constraint dates_recurrence_kind check (
    recurrence = 'none' or kind in ('birthday', 'anniversary', 'google')
  );

create table dates_google_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete set null,
  google_account_email text check (
    google_account_email is null or length(btrim(google_account_email)) between 3 and 320
  ),
  calendar_id text not null default 'primary' check (length(btrim(calendar_id)) between 1 and 512),
  calendar_summary text check (
    calendar_summary is null or length(btrim(calendar_summary)) between 1 and 256
  ),
  status text not null default 'connected' check (status in ('connected', 'needs_reauth')),
  last_sync_at timestamptz,
  last_error text check (
    last_error is null or length(btrim(last_error)) between 1 and 500
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table dates_google_credentials (
  connection_id uuid primary key references dates_google_connections(id) on delete cascade,
  refresh_token_encrypted text not null check (
    refresh_token_encrypted ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'
  ),
  access_token_encrypted text check (
    access_token_encrypted is null
    or access_token_encrypted ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'
  ),
  access_token_expires_at timestamptz,
  sync_token text check (sync_token is null or length(sync_token) between 1 and 4096),
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table dates_google_oauth_states (
  state text primary key check (length(state) between 32 and 128),
  user_id uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index dates_google_oauth_states_expiry
  on dates_google_oauth_states (expires_at);

create table dates_google_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  event_id uuid not null references dates_events(id) on delete cascade,
  calendar_id text not null check (length(btrim(calendar_id)) between 1 and 512),
  google_event_id text not null check (length(btrim(google_event_id)) between 1 and 1024),
  google_etag text,
  google_updated_at timestamptz,
  synced_hash text not null check (length(synced_hash) between 1 and 128),
  last_synced_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index dates_google_links_event
  on dates_google_links (user_id, event_id);
create unique index dates_google_links_google
  on dates_google_links (user_id, calendar_id, google_event_id);
create index dates_google_links_calendar
  on dates_google_links (user_id, calendar_id);

alter table dates_google_connections enable row level security;
alter table dates_google_credentials enable row level security;
alter table dates_google_oauth_states enable row level security;
alter table dates_google_links enable row level security;

create policy dates_google_connections_read on dates_google_connections
  for select to authenticated
  using (user_id = public.core_current_user_id());

create policy dates_google_links_read on dates_google_links
  for select to authenticated
  using (user_id = public.core_current_user_id());
