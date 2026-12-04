-- Reverse 008-group-order.sql: the order is not recoverable, it was never data
-- the product owned before this version.
alter table owe_no_members drop column if exists position;
