-- Reverse 011-recurring.sql (Finances 1.10.0): drop the recurring series
-- overrides table and its read policy. No other Finances table is touched;
-- accounts, members, movements, imports and budgets stay intact.

drop policy if exists recurring_series_overrides_read on recurring_series_overrides;
drop table if exists recurring_series_overrides;
