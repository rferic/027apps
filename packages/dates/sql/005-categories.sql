-- Dates 1.4.0 — event category catalogue (sprint 27 extra: categories with
-- colour and icon).
--
-- Expands the closed `kind` check constraint to the 18 selectable category
-- keys and keeps `source` reserved for projections from other modules. The
-- existing values `birthday`, `anniversary` and `reminder` remain valid
-- categories, so no row is rewritten. Recurrence rules are unchanged: only
-- `birthday` and `anniversary` repeat yearly and are always all-day.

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
