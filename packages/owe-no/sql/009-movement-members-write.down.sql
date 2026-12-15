-- Reverse 009-movement-members-write.sql: write policies return to the 1.8.0
-- author-or-creator rule.
drop policy if exists owe_no_movements_update on owe_no_movements;
create policy owe_no_movements_update on owe_no_movements
  for update to authenticated
  using (
    (created_by = public.core_current_user_id() or is_group_creator(group_id))
    and exists (
      select 1 from module_owe_no.owe_no_groups g
       where g.id = group_id and g.archived_at is null
    )
  )
  with check (
    (created_by = public.core_current_user_id() or is_group_creator(group_id))
    and exists (
      select 1 from module_owe_no.owe_no_groups g
       where g.id = group_id and g.archived_at is null
    )
  );

drop policy if exists owe_no_shares_write on owe_no_movement_shares;
create policy owe_no_shares_write on owe_no_movement_shares
  for all to authenticated
  using (exists (
    select 1 from module_owe_no.owe_no_movements mv
     where mv.id = movement_id
       and (mv.created_by = public.core_current_user_id() or is_group_creator(mv.group_id))
       and exists (
         select 1 from module_owe_no.owe_no_groups g
          where g.id = mv.group_id and g.archived_at is null
       )
  ))
  with check (exists (
    select 1 from module_owe_no.owe_no_movements mv
     where mv.id = movement_id
       and (mv.created_by = public.core_current_user_id() or is_group_creator(mv.group_id))
       and exists (
         select 1 from module_owe_no.owe_no_groups g
          where g.id = mv.group_id and g.archived_at is null
       )
  ));
