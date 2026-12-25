-- Reverses 006-google-calendar.sql.
--
-- Drops the Google sync tables (links, states, credentials, connections) and
-- events imported from Google (`kind = 'google'`), then restores the 1.4.0
-- kind and recurrence constraints.

drop table if exists dates_google_links;
drop table if exists dates_google_oauth_states;
drop table if exists dates_google_credentials;
drop table if exists dates_google_connections;

delete from dates_events where kind = 'google';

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
    'source'
  ));

alter table dates_events
  drop constraint if exists dates_recurrence_kind;

alter table dates_events
  add constraint dates_recurrence_kind check (
    recurrence = 'none' or kind in ('birthday', 'anniversary')
  );
