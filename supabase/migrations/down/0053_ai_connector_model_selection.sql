-- Reverses 0053_ai_connector_model_selection.sql.
--
-- Restores the connector model, prices and token budgets with neutral defaults
-- when rows already exist (the dropped values cannot be recovered) and removes
-- the usage model column. Kept under `migrations/down/` so the Supabase CLI
-- never applies it as a forward migration.

alter table public.ai_usage
  drop constraint if exists ai_usage_model_check;

alter table public.ai_usage
  drop column if exists model;

alter table public.ai_connectors
  add column if not exists model text;

update public.ai_connectors set model = 'gpt-4.1-mini' where model is null;

alter table public.ai_connectors
  alter column model set not null;

alter table public.ai_connectors
  add constraint ai_connectors_model_check check (char_length(model) between 1 and 120);

alter table public.ai_connectors
  add column if not exists input_price_micros_per_mtok int;

update public.ai_connectors set input_price_micros_per_mtok = 0 where input_price_micros_per_mtok is null;

alter table public.ai_connectors
  alter column input_price_micros_per_mtok set not null;

alter table public.ai_connectors
  add constraint ai_connectors_input_price_micros_per_mtok_check
  check (input_price_micros_per_mtok >= 0);

alter table public.ai_connectors
  add column if not exists output_price_micros_per_mtok int;

update public.ai_connectors set output_price_micros_per_mtok = 0 where output_price_micros_per_mtok is null;

alter table public.ai_connectors
  alter column output_price_micros_per_mtok set not null;

alter table public.ai_connectors
  add constraint ai_connectors_output_price_micros_per_mtok_check
  check (output_price_micros_per_mtok >= 0);

alter table public.ai_connectors
  add column if not exists max_input_tokens int not null default 32000
    constraint ai_connectors_max_input_tokens_check check (max_input_tokens >= 1000);

alter table public.ai_connectors
  add column if not exists max_output_tokens int not null default 8000
    constraint ai_connectors_max_output_tokens_check check (max_output_tokens >= 100);

comment on table public.ai_connectors is
  'Instance AI connectors: provider, model, encrypted key, prices, monthly cap and archived flag. The plaintext key never rests or leaves the server.';
