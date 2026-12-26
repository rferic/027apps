-- Sprint 22, task 15: provider consumption in the panel.
--
-- Two singleton tables of instance infrastructure, not module data:
-- - `provider_credentials` holds the read-only provider token encrypted with
--   AES-256-GCM (`packages/core/src/crypto.ts`) under `PROVIDER_TOKEN_KEY`,
--   plus the suffix (`token_suffix`) every view may show and who saved it.
--   The plaintext token never rests here and is never returned by any API.
-- - `provider_usage_cache` keeps the normalized last read (bounded daily
--   charges and usage metrics, never a raw provider body) with `read_at` so the
--   panel shows its age instead of hitting the provider on each visit.
--
-- Both tables are server-internal: RLS is enabled with no policies and
-- anon/authenticated lose every privilege, so only the service pool reaches
-- them (same boundary as 0050/0051).

create table public.provider_credentials (
  provider         text primary key check (provider in ('vercel')),
  -- `v1:<iv>:<tag>:<ciphertext>`; the plaintext never reaches the database.
  token_encrypted  text not null check (token_encrypted ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'),
  -- The only part of the token any API returns; the token is write-only.
  token_suffix     char(4) not null,
  updated_at       timestamptz not null default now(),
  updated_by       uuid references public.profiles(id) on delete set null
);

comment on table public.provider_credentials is
  'Provider credential for consumption reads: encrypted token, visible suffix, timestamp and actor. The plaintext token never rests or leaves the server.';
comment on column public.provider_credentials.token_encrypted is
  'AES-256-GCM `v1:<iv>:<tag>:<ciphertext>`; AAD binds it to `provider_tokens.<provider>`. Never returned by any API.';
comment on column public.provider_credentials.token_suffix is
  'Last four characters every read API shows; the token itself is write-only.';

create table public.provider_usage_cache (
  provider     text primary key check (provider in ('vercel')),
  outcome      text not null check (outcome in ('ok', 'no_billing', 'no_data', 'invalid_credentials', 'provider_error')),
  read_at      timestamptz not null,
  currency     char(3) check (currency is null or currency ~ '^[A-Z]{3}$'),
  charges      jsonb not null default '[]'::jsonb check (jsonb_typeof(charges) = 'array'),
  metrics      jsonb not null default '[]'::jsonb check (jsonb_typeof(metrics) = 'array'),
  error_code   text check (error_code is null or char_length(error_code) between 1 and 120)
);

comment on table public.provider_usage_cache is
  'Last normalized provider read (daily charges and usage metrics, bounded) with its read timestamp; no raw provider response and no secret.';
comment on column public.provider_usage_cache.charges is
  'Array of `{date, amountMicros}` daily charges; bounded by the service to at most 370 rows.';
comment on column public.provider_usage_cache.metrics is
  'Array of `{key, value, unit}` normalized usage metrics; never a provider body.';

alter table public.provider_credentials enable row level security;
alter table public.provider_usage_cache enable row level security;

revoke all on public.provider_credentials from anon, authenticated;
revoke all on public.provider_usage_cache from anon, authenticated;
grant all on public.provider_credentials to service_role;
grant all on public.provider_usage_cache to service_role;

-- Sin políticas: 0 filas para cualquier cliente; solo el pool de servicio lee y escribe.
