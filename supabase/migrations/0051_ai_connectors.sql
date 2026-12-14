-- Sprint 26, task 01: the Core's AI connectors and their spend ledger.
--
-- These two tables are instance infrastructure, not module data: any module may
-- use the same connectors through the Core gateway, so they live in `public`
-- and never in a module schema. `ai_connectors` holds the provider, model,
-- encrypted key (AES-256-GCM, `packages/core/src/crypto.ts`), prices, monthly
-- cap and the archived flag that is the only deletion v1 has. `ai_usage` is the
-- per-call ledger the monthly cap reads; it carries tokens, cost and outcome,
-- never a statement, a concept or any other content of the extraction.
--
-- Additive: no existing table is touched. Server-internal, like 0047/0049/0050:
-- RLS is enabled with no policy, and anon/authenticated lose every privilege,
-- so only the service pool reads or writes them.
--
-- The API never returns `api_key_encrypted`: it returns `api_key_last4`.
-- `key_status = 'unreadable'` records a key that no longer decrypts (missing,
-- rotated or corrupted master key); the gateway then fails closed with
-- `ai_key_unavailable` instead of calling a provider with an empty key.

create table public.ai_connectors (
  id                            uuid primary key default gen_random_uuid(),
  name                          text not null,
  provider                      text not null check (provider in ('openai', 'gemini', 'opencode_console')),
  model                         text not null,
  -- `v1:<iv>:<tag>:<ciphertext>`; the plaintext never reaches the database.
  api_key_encrypted             text not null check (api_key_encrypted ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'),
  -- The only part of the key any API returns; the plaintext is write-only.
  api_key_last4                 char(4) not null,
  key_status                    text not null default 'ok' check (key_status in ('ok', 'unreadable')),
  status                        text not null default 'active' check (status in ('active', 'no_balance', 'error')),
  status_changed_at             timestamptz,
  last_test_at                  timestamptz,
  last_test_ok                  boolean,
  -- A provider's response body never lands here: a bounded code or message.
  last_test_error               text check (last_test_error is null or char_length(last_test_error) between 1 and 120),
  input_price_micros_per_mtok   int not null check (input_price_micros_per_mtok >= 0),
  output_price_micros_per_mtok  int not null check (output_price_micros_per_mtok >= 0),
  max_input_tokens              int not null default 32000 check (max_input_tokens >= 1000),
  max_output_tokens             int not null default 8000 check (max_output_tokens >= 100),
  -- `null` = no cap for this connector.
  monthly_cap_micros            bigint check (monthly_cap_micros is null or monthly_cap_micros >= 0),
  billing_currency              char(3) not null default 'EUR',
  zero_retention_confirmed_at   timestamptz,
  zero_retention_confirmed_by   uuid references public.profiles(id) on delete set null,
  sort_order                    int not null default 0,
  -- Archiving is the deletion: a connector in use is never dropped.
  archived_at                   timestamptz,
  created_by                    uuid references public.profiles(id) on delete set null,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  constraint ai_connectors_name_check check (char_length(name) between 1 and 80),
  constraint ai_connectors_model_check check (char_length(model) between 1 and 120),
  constraint ai_connectors_name_key unique (name)
);

comment on table public.ai_connectors is
  'Instance AI connectors: provider, model, encrypted key, prices, monthly cap and archived flag. The plaintext key never rests or leaves the server.';
comment on column public.ai_connectors.api_key_encrypted is
  'AES-256-GCM `v1:<iv>:<tag>:<ciphertext>`; AAD binds it to `ai_connectors.<id>`. Never returned by any API.';
comment on column public.ai_connectors.api_key_last4 is
  'The masked fragment every read API returns; the value itself is write-only.';
comment on column public.ai_connectors.monthly_cap_micros is
  'Monthly cap in the billing currency; null means no cap. The gateway reserves the maximum cost of the call before calling.';
comment on column public.ai_connectors.archived_at is
  'Archiving is the deletion: the picker filters archived connectors, and the spend history stays.';

-- The picker lists the live connectors in their configured order; the list
-- screen also shows the archived ones, hence the non-partial index.
create index ai_connectors_archived_idx
  on public.ai_connectors (archived_at, sort_order, created_at);

create table public.ai_usage (
  id                uuid primary key default gen_random_uuid(),
  -- No cascade: a connector is archived, never deleted, so its ledger survives.
  connector_id      uuid not null references public.ai_connectors(id),
  module_key        text not null,
  operation         text not null,
  input_tokens      int not null default 0 check (input_tokens >= 0),
  output_tokens     int not null default 0 check (output_tokens >= 0),
  -- Upper bound of what the call could cost: the number the monthly cap reads.
  estimated_micros  bigint not null default 0 check (estimated_micros >= 0),
  cost_micros       bigint not null default 0 check (cost_micros >= 0),
  outcome           text not null check (outcome in ('ok', 'error', 'quota', 'rate_limited', 'cap_blocked')),
  created_at        timestamptz not null default now()
);

comment on table public.ai_usage is
  'Per-call AI spend: connector, module, tokens, cost and outcome. Holds no statement content; retained 13 months.';
comment on column public.ai_usage.estimated_micros is
  'Upper bound of the call cost, computed from the connector maximums; a blocked call records it with cost_micros = 0.';
comment on column public.ai_usage.outcome is
  'ok/error/quota/rate_limited come from the provider answer; cap_blocked is a call that never left because the cap did not cover it.';

-- The monthly cap reads one connector's current month: this is the only query
-- it needs. Retention is lazy (the next insert prunes rows older than 13
-- months), so no scheduler of its own is invented.
create index ai_usage_connector_created_idx
  on public.ai_usage (connector_id, created_at desc);

alter table public.ai_connectors enable row level security;
alter table public.ai_usage enable row level security;

-- Supabase's bootstrap grants ALL on new public tables to anon/authenticated
-- through default privileges; 0018 pinned that matrix, and a table created
-- after it inherits them again unless it says otherwise (same as 0047/0049/0050).
revoke all on public.ai_connectors from anon, authenticated;
revoke all on public.ai_usage from anon, authenticated;
grant all on public.ai_connectors to service_role;
grant all on public.ai_usage to service_role;

-- Sin políticas: 0 filas para cualquier cliente; solo el pool de servicio lee y escribe.
