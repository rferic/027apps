-- 0053 — Separate the AI connector (provider account + credential) from the
-- model chosen per module.
--
-- A connector is now provider + encrypted API key + lifecycle + cap. The model,
-- prices and token budgets moved to each module's AI selection setting (for
-- Finanzas: `finances.ai`), because the same provider account can serve
-- different modules with different models. `ai_usage` records the model chosen
-- for each call alongside the connector, tokens and cost.
--
-- Additive-safe: `public.ai_connectors` does not exist in production (0051 and
-- 0052 are staging-only); the columns dropped here are obsolete there and the
-- usage model column defaults to an empty string for any existing row.

alter table public.ai_connectors
  drop constraint if exists ai_connectors_model_check,
  drop column if exists model,
  drop column if exists input_price_micros_per_mtok,
  drop column if exists output_price_micros_per_mtok,
  drop column if exists max_input_tokens,
  drop column if exists max_output_tokens;

comment on table public.ai_connectors is
  'Instance AI connectors: provider account, encrypted key, lifecycle, monthly cap and archived flag. Models are chosen per module; the plaintext key never rests or leaves the server.';

alter table public.ai_usage
  add column if not exists model text not null default '';

alter table public.ai_usage
  add constraint ai_usage_model_check check (char_length(model) <= 120);

comment on column public.ai_usage.model is
  'Model chosen by the module AI selection for this call.';
