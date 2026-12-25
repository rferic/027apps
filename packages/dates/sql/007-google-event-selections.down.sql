-- Reverses 007-google-event-selections.sql.
--
-- Drops the per-event Google selection table; existing links, connections
-- and imported events stay untouched.

drop table if exists dates_google_event_selections;
