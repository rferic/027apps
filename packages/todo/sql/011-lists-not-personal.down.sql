-- Reverse 011-lists-not-personal.sql: the special case comes back in the schema,
-- but no row can be turned back into a personal folder: the conversion kept the
-- lists, and which one "was" personal is not recoverable.
alter table todo_groups
  add constraint todo_groups_personal_no_power
    check (kind <> 'personal' or (power_enabled = false and power_period = 'infinite'));

create unique index todo_groups_one_personal on todo_groups (owner_id) where kind = 'personal';
