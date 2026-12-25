-- Audit v2 F-11: close inherited PUBLIC EXECUTE on functions.
--
-- PostgreSQL grants EXECUTE on new functions to PUBLIC unless the schema or
-- owner default says otherwise, and the Supabase bootstrap has differed
-- between CLI versions. 0001/0012/0013/0018 grant every helper explicitly, and
-- 0019 removed anon/authenticated from postgres's defaults, but the repository
-- must not depend on a provisioner having revoked PUBLIC: pin the invariant so
-- new public functions are deny-by-default and only the explicit grants in the
-- migrations apply.

-- Existing functions in `public` lose any PUBLIC grant. Explicit grants to
-- authenticated/service_role made when each helper was created stay intact;
-- core_current_user_id (0023) is authenticated/service_role only.
revoke execute on all functions in schema public from public;

-- Supabase's dashboard "auto-enable RLS on new tables" helper is a platform
-- SECURITY DEFINER event-trigger function in `public` that is not in these
-- migrations (staging has it, production does not). Client roles never call
-- it; the trigger still runs as the function owner. Revoke it only when it is
-- present so the migration applies identically to installations without it.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;

-- Module schemas created by module_installer already get the same default in
-- 0034; close any module schema whose functions still carry a PUBLIC grant.
do $$
declare
  s text;
begin
  for s in
    select nspname from pg_namespace where nspname ~ '^module_[a-z0-9_]+$'
  loop
    execute format('revoke execute on all functions in schema %I from public', s);
  end loop;
end
$$;

-- Functions created later by the roles that create application functions are
-- deny-by-default for PUBLIC. The revoke must be on the global default: an
-- `IN SCHEMA` default privilege can only add grants, never remove the built-in
-- PUBLIC EXECUTE every new function gets. Per-schema grants (0019, 0034 and
-- the module installer) stay additive and explicit; 0019's schema-scoped
-- revoke of anon/authenticated still closes the bootstrap's per-schema grants.
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role module_installer
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
