-- Sprint 24, lot O2 (redesign): the instance's own OAuth grant.
--
-- Supabase Auth is the authorization server: it proves who the user is and
-- which client holds the token (`sub`, `client_id`). What that client may do
-- over MCP is **this table's** decision, not the token's `scope` claim: the
-- hosted authorization server only issues the OIDC scopes (openid, email,
-- profile, phone, offline_access) and rejects module scopes.
--
-- One row per (user, client). Re-approving the same client updates `scopes` and
-- clears `revoked_at`; disconnecting sets `revoked_at`, which the gate reads as
-- "no module access" without deleting the audit trail.
--
-- Additive: no existing table is touched. Accessed through the service pool
-- like `profiles`; no anon/authenticated policies by design.
create table public.oauth_grants (
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  scopes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, client_id),
  constraint oauth_grants_client_id_not_empty check (length(btrim(client_id)) > 0),
  constraint oauth_grants_scopes_is_array check (jsonb_typeof(scopes) = 'array'),
  constraint oauth_grants_revoked_after_created check (revoked_at is null or revoked_at >= created_at)
);

comment on table public.oauth_grants is
  'Per-user OAuth grant: the module scopes this client may use over MCP. Source of truth for the OAuth gate; Supabase only issues the token.';
comment on column public.oauth_grants.scopes is
  'Project module scopes (todo:read, todo:read_write, owe-no:read, owe-no:read_write). [] is a valid connection with no module access.';
comment on column public.oauth_grants.revoked_at is
  'Set when the user disconnects the client; the gate ignores revoked rows and the row stays for audit.';

alter table public.oauth_grants enable row level security;

-- Supabase's bootstrap grants ALL on new public tables to anon/authenticated
-- through default privileges; 0018 pinned that matrix, and a table created after
-- it inherits them again unless it says otherwise (same as 0047).
revoke all on public.oauth_grants from anon, authenticated;
grant all on public.oauth_grants to service_role;
