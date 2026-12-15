-- 1.13.0 — any active member of an open group may edit or soft-delete a movement.
--
-- The owner ruled that editing and deleting a movement is a member operation,
-- not a privilege of its author or the group creator. The write policies move
-- from "author or creator" to "active member of an open group"; reads and
-- inserts stay as they were in 1.8.0. There is no DELETE policy because a
-- movement is never deleted: `deleted_at` is set by an update.
drop policy if exists owe_no_movements_update on owe_no_movements;
create policy owe_no_movements_update on owe_no_movements
  for update to authenticated
  using (
    is_group_active_member(group_id)
    and exists (
      select 1 from module_owe_no.owe_no_groups g
       where g.id = group_id and g.archived_at is null
    )
  )
  with check (
    is_group_active_member(group_id)
    and exists (
      select 1 from module_owe_no.owe_no_groups g
       where g.id = group_id and g.archived_at is null
    )
  );

-- Shares follow their movement: an active member may rewrite them while the
-- group is open.
drop policy if exists owe_no_shares_write on owe_no_movement_shares;
create policy owe_no_shares_write on owe_no_movement_shares
  for all to authenticated
  using (exists (
    select 1 from module_owe_no.owe_no_movements mv
     where mv.id = movement_id
       and is_group_active_member(mv.group_id)
       and exists (
         select 1 from module_owe_no.owe_no_groups g
          where g.id = mv.group_id and g.archived_at is null
       )
  ))
  with check (exists (
    select 1 from module_owe_no.owe_no_movements mv
     where mv.id = movement_id
       and is_group_active_member(mv.group_id)
       and exists (
         select 1 from module_owe_no.owe_no_groups g
          where g.id = mv.group_id and g.archived_at is null
       )
  ));
