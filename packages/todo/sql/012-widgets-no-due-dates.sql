-- 1.12.0 — the widget's detail stops contradicting its number.
--
-- `widget_my_tasks` said "Nothing pending" whenever the caller had no pending
-- task with a date, even with six pending tasks waiting. It now names the real
-- case: "No due dates" when there is something pending and none of it has a
-- date, and "Nothing pending" only when there is nothing pending at all. The
-- app, the web client and the panel translate the key.
create or replace function widget_my_tasks(uid uuid) returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'value', count(*),
    'label', 'Your tasks',
    'detail', case
      when count(*) filter (where t.due_on is not null and t.state = 'pending') > 0
        then 'With a date'
      when count(*) > 0 then 'No due dates'
      else 'Nothing pending'
    end
  )
  from module_todo.todo_tasks t
  join module_todo.todo_group_members m on m.group_id = t.group_id and m.user_id = uid
  where t.state = 'pending' and t.assignee_id = uid;
$$;
