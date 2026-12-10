-- Reverses 0050_admin_actions.sql.
--
-- The table owns everything the up migration creates (indexes, constraints,
-- comments, policies and grants), so dropping it leaves no residue. Kept under
-- `migrations/down/` so the Supabase CLI never applies it as a forward
-- migration; `packages/db-tests` reads it by path to prove the pair reverses.

drop table if exists public.admin_actions;
