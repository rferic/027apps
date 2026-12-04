-- 1.7.0 — planning and due dates for one-off tasks (spec 2026-11-29, part A).
--
-- A one-off task can now say which day it is wanted (`planned_on`, with an
-- optional local `planned_time`) and at which instant it is due (`due_on`, which
-- already existed, with an optional `due_time`). The checks keep the pairs
-- honest: a time without its day is refused, and a periodic task keeps its
-- period instead of dates, as 1.0.0 already required for `due_on`.
--
-- The two stamps make each notice one-shot, and they are what `job_due` and the
-- read-path sweep use to agree on who already announced what. A task with a
-- `due_time` stamps `due_notified_at`; the old `overdue_notified_on` (004) keeps
-- marking the day-only case, so a row announced before this version is never
-- announced again.
--
-- `job_due` runs every 5 minutes (manifest `jobs`). A module job may not write
-- the Core's outbox — module SQL never references `public` — so it stamps the
-- rows and returns the notices it wants; the dispatcher enqueues them in the
-- same transaction (module-system docs, "jobs").

alter table todo_tasks
  add column planned_on          date,
  add column planned_time        time,
  add column due_time            time,
  add column planned_notified_at timestamptz,
  add column due_notified_at     timestamptz;

alter table todo_tasks
  add constraint todo_tasks_planned_time_needs_day
    check (planned_time is null or planned_on is not null),
  add constraint todo_tasks_due_time_needs_day
    check (due_time is null or due_on is not null),
  -- The 1.0.0 `todo_tasks_periodic` check already refuses `due_on`; this one
  -- extends the same rule to the planning pair.
  add constraint todo_tasks_periodic_no_plan
    check (
      recurrence = 'none'
      or (planned_on is null and planned_time is null and due_time is null)
    );

create index todo_tasks_planned on todo_tasks (planned_on) where state = 'pending';

create function job_due() returns jsonb
language plpgsql
as $$
declare
  r record;
  n_due int := 0;
  n_planned int := 0;
  notices jsonb := '[]'::jsonb;
begin
  -- 1. Deadlines. Without a time the task is due when its day ends, which is
  --    the instant of the next local midnight; with one, at that local time.
  --    `at time zone` is what makes a daylight-saving change harmless: the
  --    instant is derived from the group's calendar, not from an offset.
  for r in
    update todo_tasks t
       set due_notified_at = now(),
           overdue_notified_on = (now() at time zone g.timezone)::date
      from todo_groups g
     where g.id = t.group_id
       and t.recurrence = 'none'
       and t.state = 'pending'
       and t.due_on is not null
       and t.due_notified_at is null
       and t.overdue_notified_on is null
       and (t.due_on + coalesce(t.due_time, time '24:00')) at time zone g.timezone <= now()
    returning t.id, t.group_id, t.assignee_id, t.title, g.name as group_name
  loop
    notices := notices || jsonb_build_object(
      'type', case when r.assignee_id is null
                   then 'todo.task_overdue'
                   else 'todo.task_overdue_assigned' end,
      'target', case when r.assignee_id is null
                     then 'channel:todo-group-' || r.group_id::text
                     else 'user' end,
      'subject_id', r.assignee_id,
      'resource', jsonb_build_object(
        'task_id', r.id,
        'title', r.title,
        'description', r.title,
        'group_id', r.group_id,
        'group_name', r.group_name,
        'actor_id', null,
        'actor_name', ''
      ),
      'notify', jsonb_build_array('push')
    );
    n_due := n_due + 1;
  end loop;

  -- 2. Plans. A planned day without a time counts from its first minute: the
  --    point of the notice is "today is the day". When the plan and the
  --    deadline fall on the same instant only the deadline is announced, so the
  --    plan is stamped without a notice (spec §2.3).
  for r in
    update todo_tasks t
       set planned_notified_at = now()
      from todo_groups g
     where g.id = t.group_id
       and t.recurrence = 'none'
       and t.state = 'pending'
       and t.planned_on is not null
       and t.planned_notified_at is null
       and (t.planned_on + coalesce(t.planned_time, time '00:00')) at time zone g.timezone <= now()
    returning t.id, t.group_id, t.assignee_id, t.title, g.name as group_name,
              (t.due_on is not null
               and (t.due_on + coalesce(t.due_time, time '24:00')) at time zone g.timezone
                 = (t.planned_on + coalesce(t.planned_time, time '00:00')) at time zone g.timezone)
              as same_instant
  loop
    if not r.same_instant then
      notices := notices || jsonb_build_object(
        'type', case when r.assignee_id is null
                     then 'todo.task_planned'
                     else 'todo.task_planned_assigned' end,
        'target', case when r.assignee_id is null
                       then 'channel:todo-group-' || r.group_id::text
                       else 'user' end,
        'subject_id', r.assignee_id,
        'resource', jsonb_build_object(
          'task_id', r.id,
          'title', r.title,
          'description', r.title,
          'group_id', r.group_id,
          'group_name', r.group_name,
          'actor_id', null,
          'actor_name', ''
        ),
        'notify', jsonb_build_array('push')
      );
      n_planned := n_planned + 1;
    end if;
  end loop;

  return jsonb_build_object('due', n_due, 'planned', n_planned, 'notices', notices);
end
$$;
