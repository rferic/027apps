-- Reverses 0052_ai_provider_anthropic_openrouter.sql.
--
-- Restores the three-provider check. A row already using `anthropic` or
-- `openrouter` must be removed or re-pointed first, or the constraint refuses
-- to come back; the reversal never deletes a connector silently. Kept under
-- `migrations/down/` so the Supabase CLI never applies it as a forward
-- migration; `packages/db-tests` reads it by path to prove the pair reverses.

alter table public.ai_connectors
  drop constraint if exists ai_connectors_provider_check;

alter table public.ai_connectors
  add constraint ai_connectors_provider_check
  check (provider in ('openai', 'gemini', 'opencode_console'));
