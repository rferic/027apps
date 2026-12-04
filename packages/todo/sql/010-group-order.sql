-- 1.10.0 — each member orders their own list (owner: "me falta poder ordenar
-- los grupos").
--
-- The order is personal: the row lives on the membership, so one person moving
-- a group never moves it for the rest. The backfill keeps today's visible order
-- (personal first, then the oldest) for every member, so nothing jumps.
alter table todo_group_members
  add column position integer not null default 0;

update todo_group_members m
   set position = r.position
  from (
    select gm.id,
           row_number() over (
             partition by gm.user_id
             order by (g.kind = 'personal') desc, g.created_at, g.id
           ) - 1 as position
      from todo_group_members gm
      join todo_groups g on g.id = gm.group_id
  ) r
 where r.id = m.id;
