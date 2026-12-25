-- Reverse 011-alert-days.sql to 1.8.0.
--
-- Drops the alert-days validity constraint, the `alert_days` column and its
-- helper function. No document, number, renewal or event link row is deleted;
-- 1.8.0 returns to the fixed 60/30/7 reminder cadence.

alter table papers drop constraint if exists papers_alert_days_valid;
alter table papers drop column if exists alert_days;
drop function if exists paper_alert_days_valid(int[]);
