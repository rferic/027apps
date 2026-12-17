-- Finances 1.10.0 (recurring expenses and upcoming charges): manual status
-- overrides for recurring series derived deterministically from confirmed
-- movements. A series is identified by (account_id, series_key) where
-- series_key is the movement's normalized concept (or a normalized fallback),
-- so reimports and category corrections never orphan the decision.
--
-- Only two manual states are stored: `confirmed` (the user confirms the series
-- as a recurring expense) and `muted` (silenced: hidden from the default list
-- and excluded from the monthly/annual totals until restored). No row means
-- `detected`. Restoring deletes the row; setting a status is an idempotent
-- upsert. Clearing an account's imported data (resetAccountData) deletes these
-- rows too because the movements they were derived from are wiped.
--
-- RLS filters SELECT by shared-account membership through the existing
-- finances_my_membership view; writes come only through the service-role use
-- cases, like the rest of the module.

create table recurring_series_overrides (
  account_id uuid not null references accounts(id) on delete cascade,
  series_key text not null
    check (series_key ~ '^[a-z0-9]+(?: [a-z0-9]+)*$' and length(series_key) between 1 and 160),
  status text not null check (status in ('confirmed', 'muted')),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (account_id, series_key)
);

create index recurring_series_overrides_account
  on recurring_series_overrides (account_id);

alter table recurring_series_overrides enable row level security;

create policy recurring_series_overrides_read on recurring_series_overrides
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));
