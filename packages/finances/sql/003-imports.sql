-- Finances 1.2.0 (spec 2026-12-14 §4.1, §4.2, §4.4, §4.5, §6.3): confirmed
-- imports, their movements and post-confirmation decisions. This is the only
-- place that writes confirmed financial data; the client-side review is never
-- stored and the statement file is never persisted.
--
-- `movements` carries the batch occurrence ordinal so two identical rows in one
-- import stay two distinct movements, while `(bank_account_id, dedupe_key,
-- occurrence)` makes a re-import skip only what is already stored. The import
-- record stores checksum outcome and acknowledgements only, never the raw
-- extraction or the statement. `rules.learned_from` keeps the traceability of
-- what a confirmation taught. RLS filters SELECT by shared-account membership;
-- writes come only through the service-role use cases.

create table imports (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  bank_account_id uuid not null references bank_accounts(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  movements_created int not null check (movements_created >= 0),
  movements_skipped int not null check (movements_skipped >= 0),
  ai_connector_id uuid,
  ai_model text,
  ai_prompt_version text,
  checksum_ok boolean,
  checksum_ack_reason text check (checksum_ack_reason in ('mismatch', 'unverifiable')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (period_end >= period_start),
  check (checksum_ack_reason is distinct from 'mismatch' or checksum_ok is false),
  check (checksum_ack_reason is distinct from 'unverifiable' or checksum_ok is null),
  check (checksum_ack_reason is null or checksum_ok is not true)
);

create table movements (
  id uuid primary key default gen_random_uuid(),
  import_id uuid references imports(id) on delete set null,
  account_id uuid not null references accounts(id) on delete cascade,
  bank_account_id uuid not null references bank_accounts(id) on delete cascade,
  occurred_on date not null,
  amount_minor bigint not null check (amount_minor <> 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  concept text not null check (length(concept) between 1 and 300),
  normalized_concept text not null check (length(normalized_concept) between 1 and 160),
  dedupe_concept text not null check (length(dedupe_concept) between 1 and 300),
  normalization_version int not null check (normalization_version >= 1),
  category_key text not null references categories(key),
  nature nature_domain not null,
  recurring recurring_domain not null,
  cost_type cost_type_domain not null,
  beneficiary beneficiary_domain not null,
  reimbursable reimbursable_domain not null,
  envelope_id uuid references envelopes(id) on delete set null,
  matched_rule_id uuid references rules(id) on delete set null,
  dedupe_key char(64) not null,
  occurrence int not null default 1 check (occurrence >= 1),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bank_account_id, dedupe_key, occurrence),
  check (category_key is distinct from 'internal.transfer' or nature = 'transfer'),
  check (reimbursable not in ('yes', 'pending') or category_key like 'trabajo.%')
);

create table movement_decisions (
  id uuid primary key default gen_random_uuid(),
  movement_id uuid not null references movements(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('override', 'rule_applied')),
  applied_rule_id uuid references rules(id) on delete set null,
  created_rule_id uuid references rules(id) on delete set null,
  overrode_rule_id uuid references rules(id) on delete set null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index movements_account_occurred on movements (account_id, occurred_on desc);
create index movements_import on movements (import_id);
create index movements_envelope_occurred on movements (envelope_id, occurred_on);
create index movements_category_occurred on movements (category_key, occurred_on);
create index movements_account_beneficiary_occurred
  on movements (account_id, beneficiary, occurred_on);
create index movements_account_reimbursable_active
  on movements (account_id, reimbursable) where reimbursable in ('yes', 'pending');
create index imports_account_created on imports (account_id, created_at desc);
create index imports_bank_created on imports (bank_account_id, created_at desc);
create index movement_decisions_movement_created
  on movement_decisions (movement_id, created_at desc);

alter table imports enable row level security;
alter table movements enable row level security;
alter table movement_decisions enable row level security;

create policy imports_read on imports
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create policy movements_read on movements
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create policy movement_decisions_read on movement_decisions
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));
