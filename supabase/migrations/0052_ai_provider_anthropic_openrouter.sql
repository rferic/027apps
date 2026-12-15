-- 0052 — AI connectors accept Claude (Anthropic) and OpenRouter.
--
-- Additive: the provider check now accepts the five fixed-host providers the
-- Core gateway knows. Existing rows keep their provider, and the fixed host
-- rule still lives in code (`AI_PROVIDER_HOSTS`); no connector supplies a URL.

alter table public.ai_connectors
  drop constraint if exists ai_connectors_provider_check;

alter table public.ai_connectors
  add constraint ai_connectors_provider_check
  check (provider in ('openai', 'gemini', 'opencode_console', 'anthropic', 'openrouter'));
