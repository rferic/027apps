-- Reverse 010-group-order.sql: the order is not recoverable, it never was data
-- the product owned before this version.
alter table todo_group_members drop column if exists position;
