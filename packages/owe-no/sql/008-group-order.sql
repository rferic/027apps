-- 1.9.0 — each member orders their own list of groups, as NotNow does.
--
-- The position lives on the membership: moving a group never moves it for the
-- rest. The backfill keeps today's visible order (newest group first) for every
-- member, so nothing jumps on the first load.
alter table owe_no_members
  add column position integer not null default 0;

update owe_no_members m
   set position = r.position
  from (
    select mem.id,
           row_number() over (
             partition by mem.user_id
             order by g.created_at desc, mem.id
           ) - 1 as position
      from owe_no_members mem
      join owe_no_groups g on g.id = mem.group_id
     where mem.user_id is not null
  ) r
 where r.id = m.id;
