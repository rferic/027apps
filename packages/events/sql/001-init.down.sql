-- Reverse 001-init.sql. The job functions go first, then the policies that
-- reference the view and the view that reads the tables, and finally the
-- tables in dependency order. The installer drops the schema itself.
drop function if exists job_reconcile();
drop function if exists job_remind();
drop policy if exists event_reminders_read on event_reminders;
drop policy if exists event_participants_read on event_participants;
drop policy if exists events_read on events;
drop view if exists events_my_events;
drop table if exists event_reminders;
drop table if exists event_participants;
drop table if exists events;
