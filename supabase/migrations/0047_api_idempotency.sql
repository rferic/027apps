-- Sprint-24 (batch 2): shared idempotency store for the MCP dispatch.
--
-- Same contract `docs/api/README.md` §7 states for REST and the module tables
-- already implement (module_todo.todo_idempotency, OweNo's movements): a key is
-- scoped to the caller and the endpoint, the same key with the same payload
-- replays the stored answer, and a different payload is a conflict. The primary
-- key is what makes the claim atomic from a pooled connection, without holding
-- a session lock across the write.
--
-- `status = 'pending'` means a write is in flight; `completed` carries the
-- answer that a retry replays. Rows live 24 hours and each claim prunes the
-- caller's expired ones, so the table stays bounded without a scheduler of its
-- own (the same pattern the module tables use).

create table public.api_idempotency (
  caller_kind text not null check (caller_kind in ('service', 'delegated')),
  caller_id text not null,
  key text not null,
  endpoint text not null,
  request_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (caller_kind, caller_id, key)
);

-- Retention prune: one caller's rows past 24 hours, never a full-table scan.
create index api_idempotency_caller_created_idx
  on public.api_idempotency (caller_kind, caller_id, created_at);

-- Server-internal table: RLS denies everything to anon and authenticated, and
-- the bootstrap's blanket grants are revoked from both (0018 pattern: a table
-- created after it still inherits Supabase's default privileges otherwise).
alter table public.api_idempotency enable row level security;

revoke all on public.api_idempotency from anon, authenticated;
grant all on public.api_idempotency to service_role;
