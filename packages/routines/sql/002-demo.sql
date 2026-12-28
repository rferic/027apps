-- Routines 1.1.0 — demo seed and clear hooks (sprint 30, T07).
--
-- seed_demo(ids): three neutral English routines shared by Ana, Luis and
-- Marta — morning + evening medication (two takes), the baby bath and the
-- laundry. Yesterday's four takes are closed, with one audited correction;
-- today's takes mirror the current wall clock and tomorrow keeps one pending,
-- so a future take always exists. Idempotent: a second run returns zero.
--
-- clear_demo(): removes only the routines with the three exact demo titles.
-- The cascades take their times, participants, occurrences, personal states
-- and history; routines with any other title stay untouched.

create or replace function seed_demo(ids jsonb) returns jsonb
language plpgsql
as $$
declare
  ana uuid := (ids -> 'users' -> 0 ->> 'id')::uuid;
  luis uuid := (ids -> 'users' -> 1 ->> 'id')::uuid;
  marta uuid := (ids -> 'users' -> 2 ->> 'id')::uuid;
  local_day date;
  already uuid;
  med_id uuid;
  baby_id uuid;
  home_id uuid;
  occ uuid;
  sat timestamptz;
  routines_created int := 0;
  times_created int := 0;
  participants_created int := 0;
  occurrences_created int := 0;
  history_created int := 0;
begin
  if ana is null then
    return jsonb_build_object(
      'routines', 0, 'times', 0, 'participants', 0, 'occurrences', 0, 'history', 0
    );
  end if;

  select r.id into already
    from module_routines.routines r
   where r.created_by = ana
     and r.title in (
       'Demo · Morning and evening medication',
       'Demo · Baby bath',
       'Demo · Laundry'
     )
   limit 1;
  if already is not null then
    return jsonb_build_object(
      'routines', 0, 'times', 0, 'participants', 0, 'occurrences', 0, 'history', 0
    );
  end if;

  local_day := (now() at time zone 'Europe/Madrid')::date;

  insert into module_routines.routines
    (title, category, notes, start_date, end_date, weekdays, tz,
     default_alarm_mode, sound_enabled, vibrate_enabled,
     created_by, last_edited_by, last_edited_at)
  values
    ('Demo · Morning and evening medication', 'medication',
     'Two doses a day, morning and evening.',
     local_day - 1, null, '{1,2,3,4,5,6,7}', 'Europe/Madrid',
     'full_screen', true, true, ana, ana, now())
  returning id into med_id;
  routines_created := routines_created + 1;

  insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
  values (med_id, time '08:00', 0), (med_id, time '20:00', 1);
  times_created := times_created + 2;

  insert into module_routines.routines
    (title, category, notes, start_date, end_date, weekdays, tz,
     default_alarm_mode, sound_enabled, vibrate_enabled,
     created_by, last_edited_by, last_edited_at)
  values
    ('Demo · Baby bath', 'baby', 'Bath and pyjamas.',
     local_day - 1, null, '{1,2,3,4,5,6,7}', 'Europe/Madrid',
     'full_screen', true, true, ana, ana, now())
  returning id into baby_id;
  routines_created := routines_created + 1;

  insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
  values (baby_id, time '18:30', 0);
  times_created := times_created + 1;

  insert into module_routines.routines
    (title, category, notes, start_date, end_date, weekdays, tz,
     default_alarm_mode, sound_enabled, vibrate_enabled,
     created_by, last_edited_by, last_edited_at)
  values
    ('Demo · Laundry', 'home', 'Check the washing machine.',
     local_day - 1, null, '{1,2,3,4,5,6,7}', 'Europe/Madrid',
     'full_screen', true, true, ana, ana, now())
  returning id into home_id;
  routines_created := routines_created + 1;

  insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
  values (home_id, time '18:00', 0);
  times_created := times_created + 1;

  insert into module_routines.routine_participants
    (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
  values
    (med_id, ana, true, 'inherit', true),
    (baby_id, ana, true, 'inherit', true),
    (home_id, ana, true, 'inherit', true);
  participants_created := participants_created + 3;

  if luis is not null then
    insert into module_routines.routine_participants
      (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
    values
      (med_id, luis, false, 'inherit', true),
      (baby_id, luis, false, 'inherit', true),
      (home_id, luis, false, 'inherit', true);
    participants_created := participants_created + 3;
  end if;

  if marta is not null then
    insert into module_routines.routine_participants
      (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
    values
      (med_id, marta, false, 'inherit', true),
      (baby_id, marta, false, 'inherit', true),
      (home_id, marta, false, 'inherit', true);
    participants_created := participants_created + 3;
  end if;

  -- Yesterday: medication 08:00 marked done by Luis.
  sat := module_routines.routine_scheduled_at(local_day - 1, time '08:00', 'Europe/Madrid');
  insert into module_routines.routine_occurrences
    (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
     resolved_by, resolved_at, take_notified_at)
  values
    (med_id, local_day - 1, time '08:00', sat, 'done', luis,
     sat + interval '12 minutes', sat)
  returning id into occ;
  occurrences_created := occurrences_created + 1;
  insert into module_routines.routine_history
    (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
     to_state, actor_id, source, note, created_at)
  values
    (med_id, occ, local_day - 1, time '08:00', null, 'done', luis, 'manual',
     null, sat + interval '10 minutes');
  history_created := history_created + 1;

  -- Yesterday: medication 20:00 closed as not done after an audited correction.
  sat := module_routines.routine_scheduled_at(local_day - 1, time '20:00', 'Europe/Madrid');
  insert into module_routines.routine_occurrences
    (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
     resolved_by, resolved_at, take_notified_at)
  values
    (med_id, local_day - 1, time '20:00', sat, 'skipped', luis,
     sat + interval '25 minutes', sat)
  returning id into occ;
  occurrences_created := occurrences_created + 1;
  insert into module_routines.routine_history
    (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
     to_state, actor_id, source, note, created_at)
  values
    (med_id, occ, local_day - 1, time '20:00', null, 'done', ana, 'manual',
     null, sat + interval '8 minutes'),
    (med_id, occ, local_day - 1, time '20:00', 'done', 'skipped', luis, 'correction',
     'Not given; marked as done by mistake.', sat + interval '25 minutes');
  history_created := history_created + 2;

  -- Yesterday: baby bath missed past the grace window.
  sat := module_routines.routine_scheduled_at(local_day - 1, time '18:30', 'Europe/Madrid');
  insert into module_routines.routine_occurrences
    (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
     resolved_by, resolved_at, take_notified_at)
  values
    (baby_id, local_day - 1, time '18:30', sat, 'missed', null,
     sat + interval '60 minutes', sat)
  returning id into occ;
  occurrences_created := occurrences_created + 1;
  insert into module_routines.routine_history
    (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
     to_state, actor_id, source, note, created_at)
  values
    (baby_id, occ, local_day - 1, time '18:30', null, 'missed', null, 'auto_missed',
     null, sat + interval '60 minutes');
  history_created := history_created + 1;

  -- Yesterday: laundry marked done by Marta.
  sat := module_routines.routine_scheduled_at(local_day - 1, time '18:00', 'Europe/Madrid');
  insert into module_routines.routine_occurrences
    (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
     resolved_by, resolved_at, take_notified_at)
  values
    (home_id, local_day - 1, time '18:00', sat, 'done', marta,
     sat + interval '4 minutes', sat)
  returning id into occ;
  occurrences_created := occurrences_created + 1;
  insert into module_routines.routine_history
    (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
     to_state, actor_id, source, note, created_at)
  values
    (home_id, occ, local_day - 1, time '18:00', null, 'done', marta, 'manual',
     null, sat + interval '4 minutes');
  history_created := history_created + 1;

  -- Today: medication 08:00.
  sat := module_routines.routine_scheduled_at(local_day, time '08:00', 'Europe/Madrid');
  if sat <= now() then
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
       resolved_by, resolved_at, take_notified_at)
    values
      (med_id, local_day, time '08:00', sat, 'done', ana, now(), sat)
    returning id into occ;
    occurrences_created := occurrences_created + 1;
    insert into module_routines.routine_history
      (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
       to_state, actor_id, source, note, created_at)
    values
      (med_id, occ, local_day, time '08:00', null, 'done', ana, 'manual',
       null, now());
    history_created := history_created + 1;
  else
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
    values
      (med_id, local_day, time '08:00', sat, 'pending');
    occurrences_created := occurrences_created + 1;
  end if;

  -- Today: medication 20:00.
  sat := module_routines.routine_scheduled_at(local_day, time '20:00', 'Europe/Madrid');
  if sat + interval '60 minutes' <= now() then
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
       resolved_by, resolved_at, take_notified_at)
    values
      (med_id, local_day, time '20:00', sat, 'missed', null,
       sat + interval '60 minutes', sat)
    returning id into occ;
    occurrences_created := occurrences_created + 1;
    insert into module_routines.routine_history
      (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
       to_state, actor_id, source, note, created_at)
    values
      (med_id, occ, local_day, time '20:00', null, 'missed', null, 'auto_missed',
       null, sat + interval '60 minutes');
    history_created := history_created + 1;
  else
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
    values
      (med_id, local_day, time '20:00', sat, 'pending');
    occurrences_created := occurrences_created + 1;
  end if;

  -- Today: baby bath.
  sat := module_routines.routine_scheduled_at(local_day, time '18:30', 'Europe/Madrid');
  if sat + interval '60 minutes' <= now() then
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
       resolved_by, resolved_at, take_notified_at)
    values
      (baby_id, local_day, time '18:30', sat, 'skipped', luis,
       sat + interval '15 minutes', sat)
    returning id into occ;
    occurrences_created := occurrences_created + 1;
    insert into module_routines.routine_history
      (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
       to_state, actor_id, source, note, created_at)
    values
      (baby_id, occ, local_day, time '18:30', null, 'skipped', luis, 'manual',
       null, sat + interval '15 minutes');
    history_created := history_created + 1;
  else
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
    values
      (baby_id, local_day, time '18:30', sat, 'pending');
    occurrences_created := occurrences_created + 1;
  end if;

  -- Today: laundry.
  sat := module_routines.routine_scheduled_at(local_day, time '18:00', 'Europe/Madrid');
  if sat + interval '60 minutes' <= now() then
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state,
       resolved_by, resolved_at, take_notified_at)
    values
      (home_id, local_day, time '18:00', sat, 'missed', null,
       sat + interval '60 minutes', sat)
    returning id into occ;
    occurrences_created := occurrences_created + 1;
    insert into module_routines.routine_history
      (routine_id, occurrence_id, occurrence_date, scheduled_time, from_state,
       to_state, actor_id, source, note, created_at)
    values
      (home_id, occ, local_day, time '18:00', null, 'missed', null, 'auto_missed',
       null, sat + interval '60 minutes');
    history_created := history_created + 1;
  else
    insert into module_routines.routine_occurrences
      (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
    values
      (home_id, local_day, time '18:00', sat, 'pending');
    occurrences_created := occurrences_created + 1;
  end if;

  -- Tomorrow: medication 08:00 stays pending, so a future take always exists.
  sat := module_routines.routine_scheduled_at(local_day + 1, time '08:00', 'Europe/Madrid');
  insert into module_routines.routine_occurrences
    (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
  values
    (med_id, local_day + 1, time '08:00', sat, 'pending');
  occurrences_created := occurrences_created + 1;

  return jsonb_build_object(
    'routines', routines_created,
    'times', times_created,
    'participants', participants_created,
    'occurrences', occurrences_created,
    'history', history_created
  );
end;
$$;

create or replace function clear_demo() returns jsonb
language plpgsql
as $$
declare
  removed int;
begin
  delete from module_routines.routines
   where title in (
     'Demo · Morning and evening medication',
     'Demo · Baby bath',
     'Demo · Laundry'
   );
  get diagnostics removed = row_count;
  return jsonb_build_object('routines', removed);
end;
$$;
