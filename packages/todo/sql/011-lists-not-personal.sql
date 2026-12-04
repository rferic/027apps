-- 1.11.0 — no personal folder: every user starts with no lists and creates the
-- ones they need. A folder only they can see is a list with no members, and the
-- special casing (no members, no power, no delete, no leave) was more product
-- than it was worth.
--
-- Existing personal folders become normal lists, with their tasks and their
-- place in the order intact; nothing is deleted. With no personal rows left,
-- the two constraints that protected the special case go.
update todo_groups
   set kind = 'group', updated_at = now()
 where kind = 'personal';

drop index if exists todo_groups_one_personal;

alter table todo_groups drop constraint if exists todo_groups_personal_no_power;
