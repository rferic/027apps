-- Reverse 004-demo.sql: drop the Core demo hooks and restore the 1.2.0 job
-- bodies (without the dismissed-projection filters). The schema itself is
-- owned by 1.0.0 and stays untouched.

drop function if exists clear_demo();
drop function if exists seed_demo(jsonb);

create or replace function job_remind() returns jsonb
language plpgsql
as $$
declare
  r record;
  uid uuid;
  recipients uuid[];
  claimed_notices int := 0;
  notices jsonb := '[]'::jsonb;
begin
  -- 1. Reminders that can no longer announce anything: more than one hour
  --    late, or due with no active event and no audience left.
  update dates_event_reminders rm
     set state = 'skipped',
         reason_code = case
           when rm.remind_at < now() - interval '1 hour' then 'late'
           else 'no_recipients'
         end,
         updated_at = now()
   where rm.state = 'scheduled'
     and (
       rm.remind_at < now() - interval '1 hour'
       or (
         rm.remind_at <= now()
         and not exists (
           select 1
             from dates_events e
            where e.id = rm.event_id
              and e.archived_at is null
              and (
                e.created_by is not null
                or exists (
                  select 1
                    from dates_event_participants p
                   where p.event_id = e.id
                     and p.user_id is not null
                )
              )
         )
       )
     );

  -- 2. Claim due reminders in remind_at order. The audience is the creator
  --    union the participants with a `user_id`, deduplicated.
  for r in
    select rm.id, rm.event_id, rm.value, rm.unit, e.title, e.starts_at
      from dates_event_reminders rm
      join dates_events e on e.id = rm.event_id
     where rm.state = 'scheduled'
       and rm.remind_at <= now()
       and rm.remind_at >= now() - interval '1 hour'
       and e.archived_at is null
       and (
         e.created_by is not null
         or exists (
           select 1
             from dates_event_participants p
            where p.event_id = e.id
              and p.user_id is not null
         )
       )
     order by rm.remind_at, rm.id
     limit 200
       for update of rm skip locked
  loop
    recipients := array(
      select distinct person
        from (
          select e.created_by as person
            from dates_events e
           where e.id = r.event_id
             and e.created_by is not null
          union
          select p.user_id as person
            from dates_event_participants p
           where p.event_id = r.event_id
             and p.user_id is not null
        ) audience
       where person is not null
       order by person
    );

    if claimed_notices + coalesce(array_length(recipients, 1), 0) > 400 then
      exit;
    end if;

    update dates_event_reminders
       set state = 'sent',
           sent_at = now(),
           updated_at = now()
     where id = r.id;

    foreach uid in array recipients loop
      notices := notices || jsonb_build_object(
        'type', 'dates.reminder',
        'target', 'user',
        'subject_id', uid,
        'resource', jsonb_build_object(
          'event_id', r.event_id,
          'title', r.title,
          'value', r.value,
          'unit', r.unit,
          'starts_at', to_char(r.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        ),
        'notify', jsonb_build_array('push')
      );
      claimed_notices := claimed_notices + 1;
    end loop;
  end loop;

  return jsonb_build_object('notices', notices);
end
$$;

-- Daily reconciliation (sprint 27 spec §6.1, §7.5, §8.5, §13). The event's
-- own `tz` decides calendar dates and the 09:00 all-day anchor; the job never
-- assumes a fixed zone and never looks at another module's schema.
--
-- 1. Expired yearly occurrences advance to the next one, preserving the
--    month/day identity of `starts_on` (29 February clamps to 28 in non-leap
--    years) and moving only `starts_at` to the new 09:00 `tz` anchor.
-- 2. Active future events reconcile `reminder_spec` against their scheduled
--    rows: stale occurrences and offsets no longer in the spec are cancelled,
--    missing offsets are materialized. `sent` and `cancelled` rows are left
--    untouched, as are archived events.
-- 3. Retention prunes terminal reminder history after 365 days and archived
--    events (with their reminders, by cascade) after 30 days.
create or replace function job_reconcile() returns jsonb
language plpgsql
as $$
declare
  r record;
  local_now timestamp;
  target_year int;
  target_month int;
  target_day int;
  last_day int;
  next_date date;
  next_anchor timestamptz;
  advanced int := 0;
  cancelled int := 0;
  inserted int := 0;
  pruned_events int := 0;
  pruned_reminders int := 0;
begin
  -- 1. Advance expired yearly occurrences.
  for r in
    select e.id, e.starts_on, e.starts_at, e.tz
      from dates_events e
     where e.recurrence = 'yearly'
       and e.archived_at is null
       and e.starts_at < now()
  loop
    local_now := now() at time zone r.tz;
    target_year := extract(year from local_now)::int;
    target_month := extract(month from r.starts_on)::int;
    target_day := extract(day from r.starts_on)::int;
    last_day := extract(day from (make_date(target_year, target_month, 1)
                 + interval '1 month' - interval '1 day'))::int;
    next_date := make_date(target_year, target_month, least(target_day, last_day));
    next_anchor := (next_date + time '09:00') at time zone r.tz;
    if next_anchor < now() then
      target_year := target_year + 1;
      last_day := extract(day from (make_date(target_year, target_month, 1)
                   + interval '1 month' - interval '1 day'))::int;
      next_date := make_date(target_year, target_month, least(target_day, last_day));
      next_anchor := (next_date + time '09:00') at time zone r.tz;
    end if;
    update dates_events
       set starts_at = next_anchor,
           updated_at = now()
     where id = r.id;
    advanced := advanced + 1;
  end loop;

  -- 2a. Cancel scheduled rows of active future events that belong to a stale
  --     occurrence or an offset no longer present in reminder_spec.
  update dates_event_reminders rm
     set state = 'cancelled',
         reason_code = case
           when rm.occurrence_at <> e.starts_at then 'date_changed'
           else 'spec_changed'
         end,
         updated_at = now()
    from dates_events e
   where e.id = rm.event_id
     and rm.state = 'scheduled'
     and e.archived_at is null
     and e.starts_at >= now()
     and (
       rm.occurrence_at <> e.starts_at
       or not exists (
         select 1
           from jsonb_array_elements(e.reminder_spec) s
          where case
                  when jsonb_typeof(s -> 'value') = 'number'
                    then (s ->> 'value')::numeric
                end = rm.value
            and (s ->> 'unit') = rm.unit
            and (s ->> 'unit') in ('hours', 'days')
       )
     );
  get diagnostics cancelled = row_count;

  -- 2b. Materialize the missing offsets for active future events. `days`
  --     subtracts calendar days in the event zone keeping the local time;
  --     `hours` subtracts exact UTC hours. Only reminders still in the future
  --     are armed. A live row (scheduled, sent or skipped) already covering
  --     the offset and occurrence blocks a duplicate.
  insert into dates_event_reminders (event_id, value, unit, occurrence_at, remind_at, state)
  select e.id,
         o.value_num::int,
         o.unit,
         e.starts_at,
         case
           when o.unit = 'hours'
             then e.starts_at - make_interval(hours => o.value_num::int)
           else ((e.starts_at at time zone e.tz)
                 - make_interval(days => o.value_num::int)) at time zone e.tz
         end,
         'scheduled'
    from dates_events e
    cross join lateral (
      select
        case
          when jsonb_typeof(s -> 'value') = 'number'
            then (s ->> 'value')::numeric
        end as value_num,
        case when (s ->> 'unit') in ('hours', 'days') then s ->> 'unit' end as unit
      from jsonb_array_elements(e.reminder_spec) s
    ) o
   where e.archived_at is null
     and e.starts_at >= now()
     and o.value_num between 1 and 365
     and o.value_num = trunc(o.value_num)
     and o.unit is not null
     and (
       case
         when o.unit = 'hours'
           then e.starts_at - make_interval(hours => o.value_num::int)
         else ((e.starts_at at time zone e.tz)
               - make_interval(days => o.value_num::int)) at time zone e.tz
       end
     ) >= now()
     and not exists (
       select 1
         from dates_event_reminders rm
        where rm.event_id = e.id
          and rm.value = o.value_num::int
          and rm.unit = o.unit
          and rm.occurrence_at = e.starts_at
          and rm.state <> 'cancelled'
     );
  get diagnostics inserted = row_count;

  -- 3. Retention.
  delete from dates_event_reminders rm
   where rm.state in ('sent', 'cancelled', 'skipped')
     and coalesce(
           case when rm.state = 'sent' then rm.sent_at end,
           rm.updated_at
         ) < now() - interval '365 days';
  get diagnostics pruned_reminders = row_count;

  delete from dates_events e
   where e.archived_at is not null
     and e.archived_at < now() - interval '30 days';
  get diagnostics pruned_events = row_count;

  return jsonb_build_object(
    'advanced', advanced,
    'cancelled', cancelled,
    'inserted', inserted,
    'pruned_events', pruned_events,
    'pruned_reminders', pruned_reminders
  );
end
$$;
