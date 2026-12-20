-- Reverse 002-renewals.sql: drop the retention job function and the cycle history.
drop function if exists job_retention();
drop table if exists document_renewals;
