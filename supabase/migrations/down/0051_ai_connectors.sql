-- Reverses 0051_ai_connectors.sql.
--
-- The tables own everything the up migration creates (indexes, constraints,
-- comments and grants), so dropping them leaves no residue. `ai_usage` goes
-- first because its foreign key references `ai_connectors`. Kept under
-- `migrations/down/` so the Supabase CLI never applies it as a forward
-- migration; `packages/db-tests` reads it by path to prove the pair reverses.

drop table if exists public.ai_usage;
drop table if exists public.ai_connectors;
