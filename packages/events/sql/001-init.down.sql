-- Reverse 001-init.sql. The policies reference the view and the view reads the
-- tables, so the policies go first, then the view and finally the tables in
-- dependency order. The installer drops the schema itself.
drop policy if exists event_reminders_read on event_reminders;
drop policy if exists event_participants_read on event_participants;
drop policy if exists events_read on events;
drop view if exists events_my_events;
drop table if exists event_reminders;
drop table if exists event_participants;
drop table if exists events;
