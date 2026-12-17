-- Reverse 012-statement-reminders.sql (Finances 1.11.0): drop the reminder job
-- functions, the dedupe log table with its read policy and the per-bank
-- reminder column. Accounts, bank accounts, imports and the other Finances
-- tables stay intact.

drop function if exists job_statement_reminders();
drop function if exists statement_reminders_at(timestamptz, int, text);
drop policy if exists statement_reminder_log_read on statement_reminder_log;
drop table if exists statement_reminder_log;
alter table bank_accounts drop column if exists statement_reminder_enabled;
