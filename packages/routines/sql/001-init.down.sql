-- Reverse 001-init.sql. Job and widget functions go first, then the tables in
-- dependency order, then the helper functions the checks and defaults used.
drop function if exists job_tick();
drop function if exists widget_next_app(uuid);
drop function if exists widget_today_app(uuid);
drop function if exists widget_next(uuid);
drop function if exists widget_pending(uuid);
drop table if exists routine_history;
drop table if exists routine_person_states;
drop table if exists routine_occurrences;
drop table if exists routine_participants;
drop table if exists routine_times;
drop table if exists routines;
drop function if exists routine_weekdays_valid(smallint[]);
drop function if exists routine_scheduled_at(date, time, text);
