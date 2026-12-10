-- Reverse 012-widgets-no-due-dates.sql: the two-way case comes back, so the
-- detail says "Nothing pending" again whenever no pending task has a date.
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
      else 'Nothing pending'
    end
  )
  from module_todo.todo_tasks t
  join module_todo.todo_group_members m on m.group_id = t.group_id and m.user_id = uid
  where t.state = 'pending' and t.assignee_id = uid;
$$;
