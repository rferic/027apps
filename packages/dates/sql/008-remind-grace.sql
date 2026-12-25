-- Dates 1.7.0 — reminder job tolerates a late module-jobs tick.
--
-- The module-jobs dispatcher is driven by a GitHub Actions schedule that runs
-- only a few times per day (observed ticks hours apart), while `job_remind`
-- used to discard every reminder more than one hour late as `skipped/late`.
-- That left most reminders unsent. The late boundary is widened to 24 hours:
-- a reminder is still delivered by the first tick of the day, while anything
-- more than a day late stays skipped instead of announcing stale dates.
--
-- Replaces `job_remind` from 1.3.0; its down restores that body verbatim.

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
  -- 1. Reminders that can no longer announce anything: more than 24 hours
  --    late, or due with no active event and no audience left.
  update dates_event_reminders rm
     set state = 'skipped',
         reason_code = case
           when rm.remind_at < now() - interval '24 hours' then 'late'
           else 'no_recipients'
         end,
         updated_at = now()
   where rm.state = 'scheduled'
     and (
       rm.remind_at < now() - interval '24 hours'
       or (
         rm.remind_at <= now()
         and not exists (
           select 1
             from dates_events e
            where e.id = rm.event_id
              and e.archived_at is null
              and e.dismissed_at is null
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
       and rm.remind_at >= now() - interval '24 hours'
       and e.archived_at is null
       and e.dismissed_at is null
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
