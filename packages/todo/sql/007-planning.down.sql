drop function if exists job_due();
drop index if exists todo_tasks_planned;

alter table todo_tasks
  drop constraint if exists todo_tasks_periodic_no_plan,
  drop constraint if exists todo_tasks_due_time_needs_day,
  drop constraint if exists todo_tasks_planned_time_needs_day;

alter table todo_tasks
  drop column if exists due_notified_at,
  drop column if exists planned_notified_at,
  drop column if exists due_time,
  drop column if exists planned_time,
  drop column if exists planned_on;
