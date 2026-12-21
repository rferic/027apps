-- Reverse 002-source.sql. Restore the 1.0.0 audience view first (dismissed_at
-- is gone once the columns drop), delete source projections with their
-- reminders and participants by cascade, then drop the trace and the columns.
-- The origin keeps its own data; only the projection rows disappear.

create or replace view dates_my_events as
  select e.id as event_id
    from dates_events e
   where e.created_by = public.core_current_user_id()
     and e.archived_at is null
  union
  select p.event_id
    from dates_event_participants p
    join dates_events e on e.id = p.event_id
   where p.user_id = public.core_current_user_id()
     and e.archived_at is null;

delete from dates_events where kind = 'source';

drop table if exists dates_event_link_ops;

alter table dates_events
  drop constraint if exists dates_dismissed_author,
  drop constraint if exists dates_dismissed_source,
  drop constraint if exists dates_source_field_length,
  drop constraint if exists dates_source_record_id_length,
  drop constraint if exists dates_source_module_key_length,
  drop constraint if exists dates_source_terna;

drop index if exists dates_source_unique;

alter table dates_events
  drop column if exists source_module_key,
  drop column if exists source_record_id,
  drop column if exists source_field,
  drop column if exists dismissed_at,
  drop column if exists dismissed_by;
