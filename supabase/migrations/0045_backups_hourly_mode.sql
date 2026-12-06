-- Owner decision 2026-12-05: the hourly cadence is configurable. `interval`
-- keeps a one-hour loss window; `slot` aligns the first run of the day with
-- `backups.hour` (at the cost of a bigger overnight gap).

insert into public.settings
  (category_key, key, label, help, value, is_secret, is_public, mcp_access, sort_order)
values
  ('backups', 'backups.hourly_mode', 'Hourly mode',
   'interval: one run every 60 minutes; slot: the first run of the day waits for the slot hour.',
   '"interval"', false, false, 'none', 25)
on conflict (category_key, key) do nothing;
