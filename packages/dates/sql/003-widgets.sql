-- Dates 1.2.0 — dashboard widgets (sprint 27, spec §6.3).
--
-- Both resolvers live in the module schema, take the caller's uuid and filter
-- by the same audience as the API (the creator or a participant with a
-- user_id), excluding archived and dismissed events. The window uses
-- starts_at, which for an all-day event is its derived 09:00 tz anchor; it
-- never promises the calendar month's exact set. They return numbers and
-- English keys only: the panel and the app translate them with the module
-- locales and replace params, and SQL never pluralizes.

create function widget_upcoming(user_id uuid) returns jsonb
language sql
stable
as $$
  with upcoming as (
    select e.id, e.title, e.starts_at
      from module_dates.dates_events e
     where e.archived_at is null
       and e.dismissed_at is null
       and (
         e.created_by = $1
         or exists (
           select 1
             from module_dates.dates_event_participants p
            where p.event_id = e.id and p.user_id = $1
         )
       )
       and e.starts_at >= now()
       and e.starts_at <= now() + interval '7 days'
  ),
  next_event as (
    select title from upcoming order by starts_at asc, id asc limit 1
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'value', (select count(*) from upcoming),
    'label', 'Upcoming events',
    'detail', (select 'Next: {title}' from next_event),
    'params', (select jsonb_build_object('title', title) from next_event)
  ));
$$;

create function widget_next(user_id uuid) returns jsonb
language sql
stable
as $$
  with next_event as (
    select e.title, e.starts_at
      from module_dates.dates_events e
     where e.archived_at is null
       and e.dismissed_at is null
       and (
         e.created_by = $1
         or exists (
           select 1
             from module_dates.dates_event_participants p
            where p.event_id = e.id and p.user_id = $1
         )
       )
       and e.starts_at >= now()
     order by e.starts_at asc, e.id asc
     limit 1
  )
  select case
    when exists (select 1 from next_event) then
      jsonb_build_object(
        'value', (select ceil(extract(epoch from (starts_at - now())) / 86400)::int from next_event),
        'label', 'Days to next event',
        'detail', '{title}',
        'params', jsonb_build_object('title', (select title from next_event))
      )
    else
      jsonb_build_object('value', 0, 'label', 'Days to next event')
  end;
$$;
