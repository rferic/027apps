-- Papers 1.9.0 (task 250): configurable per-document alert timing.
--
-- `papers.alert_days integer[] not null default '{60,30,7}'` holds the days
-- before `expires_on` on which the linked Dates event reminds the owner. Every
-- existing document keeps the historical 60/30/7 cadence through the column
-- default. `paper_alert_days_valid` enforces 1..10 unique whole days between
-- 1 and 365, so an idempotent constraint keeps the stored list well formed;
-- the API and service additionally normalize it in descending order. The
-- alerts switch still requires an expiry date.

alter table papers
  add column alert_days int[] not null default array[60, 30, 7];

create or replace function paper_alert_days_valid(days int[]) returns boolean
language sql
immutable
as $$
  select days is not null
    and cardinality(days) between 1 and 10
    and array_lower(days, 1) = 1
    and not exists (
      select 1 from unnest(days) as value
       where value is null or value < 1 or value > 365
    )
    and (select count(distinct value) from unnest(days) as value) = cardinality(days);
$$;

alter table papers
  add constraint papers_alert_days_valid check (paper_alert_days_valid(alert_days));
