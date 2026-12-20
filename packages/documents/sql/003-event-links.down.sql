-- Reverse 003-event-links.sql: drop the link table (policy and indexes go with
-- it) and the alerts switch column (its check goes with the column).
drop table if exists document_event_links;
alter table documents drop column if exists alerts_enabled;
