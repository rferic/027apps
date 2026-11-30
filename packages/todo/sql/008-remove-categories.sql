-- 1.8.0 — categories leave the module (spec 2026-11-30-todo-remove-categories).
--
-- The catalog was an axis the groups never used and one more field on every
-- create form. The column goes first: dropping the table would take it along,
-- but saying both keeps the intent readable. The assignments are not
-- recoverable by design; `008-remove-categories.down.sql` recreates the schema
-- empty so a downgrade does not break.
--
-- `seed_demo` (005) still inserts a category, so this version redefines it
-- without one. The rest of the demo — the group, its five tasks, the planning,
-- the power total and the personal folder — stays exactly as 1.4.0 left it.

alter table todo_tasks drop column category_id;
drop table todo_categories cascade;

create or replace function seed_demo(ids jsonb) returns jsonb
language plpgsql
as $$
declare
  ana uuid := (ids -> 'users' -> 0 ->> 'id')::uuid;
  luis uuid := (ids -> 'users' -> 1 ->> 'id')::uuid;
  gid uuid;
  personal uuid;
begin
  if ana is null then
    return jsonb_build_object('groups', 0);
  end if;
  select id into gid from module_todo.todo_groups
   where name = 'Demo family' and kind = 'group' and owner_id = ana
   limit 1;
  if gid is not null then
    return jsonb_build_object('groups', 0);
  end if;

  insert into module_todo.todo_groups (name, kind, owner_id, timezone, power_enabled, power_period)
  values ('Demo family', 'group', ana, 'Europe/Madrid', true, 'monthly')
  returning id into gid;

  insert into module_todo.todo_group_members (group_id, user_id, role) values (gid, ana, 'owner');
  if luis is not null then
    insert into module_todo.todo_group_members (group_id, user_id, role) values (gid, luis, 'member');
  end if;

  insert into module_todo.todo_seasons (group_id, number, period, started_on)
  values (gid, 1, 'monthly', current_date);

  insert into module_todo.todo_tasks (group_id, title, notes, power, assignee_id, created_by)
  values
    (gid, '🛒 Comprar para la semana', 'La lista está en la nevera', 2, ana, ana),
    (gid, '🧾 Pagar la comunidad', null, 5, null, ana),
    (gid, '💡 Cambiar la bombilla del pasillo', null, 1, luis, ana);

  -- Planning is what the 1.7.0 demo shows: one task on a day, another at a time.
  insert into module_todo.todo_tasks
    (group_id, title, notes, power, assignee_id,
     planned_on, planned_time, created_by)
  values
    (gid, '🧺 Tender la ropa', 'La colada está puesta', 1, ana, current_date + 1, null, ana),
    (gid, '🩺 Pedir cita en el centro de salud', null, 2, null,
     current_date + 2, time '18:00', ana);

  update module_todo.todo_tasks set state = 'done', completed_at = now(), completed_by = luis
   where group_id = gid and title like '%bombilla%';

  if luis is not null then
    insert into module_todo.todo_power_totals (group_id, user_id, season_number, points, tasks_done)
    values (gid, luis, 1, 1, 1);
  end if;

  select id into personal from module_todo.todo_groups where kind = 'personal' and owner_id = ana;
  if personal is null then
    insert into module_todo.todo_groups (name, kind, owner_id, timezone)
    values ('Personal', 'personal', ana, 'Europe/Madrid')
    returning id into personal;
    insert into module_todo.todo_group_members (group_id, user_id, role) values (personal, ana, 'owner');
  end if;

  return jsonb_build_object('groups', 1, 'tasks', 5);
end;
$$;
