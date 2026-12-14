-- Finanzas 1.1.0 (spec 2026-12-14 §4.2, §7): learned rules and durable
-- exceptions. A rule belongs to a shared account; `bank_account_id` narrows it
-- to one bank account and null applies it to the whole account. A fixed
-- `amount_minor` turns a rule into a durable exception anchored to that amount.
--
-- Confirmation feedback stores `learned_from` with the movement that taught the
-- rule (traceability; never rewrites confirmed movements). The normalization
-- version travels with the rule so a future normaliser does not rewrite history.
-- RLS filters SELECT by shared-account membership; writes only come through the
-- service-role use cases, never through PostgREST.

create table rules (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  bank_account_id uuid references bank_accounts(id) on delete cascade,
  origin text not null check (origin in ('confirmation', 'manual')),
  pattern text not null check (length(pattern) between 1 and 160),
  match text not null default 'exact' check (match in ('exact', 'prefix', 'contains')),
  amount_minor bigint,
  category_key text not null references categories(key),
  nature nature_domain not null,
  recurring recurring_domain not null,
  cost_type cost_type_domain not null,
  beneficiary beneficiary_domain not null,
  reimbursable reimbursable_domain not null,
  envelope_id uuid references envelopes(id) on delete set null,
  active bool not null default true,
  precedence int not null default 0,
  normalization_version int not null check (normalization_version >= 1),
  hits int not null default 0 check (hits >= 0),
  last_hit_at timestamptz,
  learned_from jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (account_id, bank_account_id, pattern, match, amount_minor)
);

create index rules_lookup on rules (account_id, bank_account_id, match);

alter table rules enable row level security;

create policy rules_read on rules
  for select to authenticated
  using (account_id in (select account_id from finanzas_my_membership));
