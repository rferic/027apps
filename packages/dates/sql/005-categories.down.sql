-- Reverse 005-categories.sql: restore the 1.3.0 closed kind list. Categories
-- introduced in 1.4.0 map to the generic `reminder` category (they were never
-- yearly, so the recurrence checks stay satisfied); legacy keys and `source`
-- projections are untouched.

update dates_events
   set kind = 'reminder'
 where kind not in ('birthday', 'anniversary', 'reminder', 'source');

alter table dates_events
  drop constraint if exists dates_events_kind_check;

alter table dates_events
  add constraint dates_events_kind_check check (kind in ('birthday','anniversary','reminder','source'));
