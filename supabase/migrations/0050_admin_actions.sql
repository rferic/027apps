-- Sprint 25, task 07: the audit trail behind the administration catalogue.
--
-- One row per administration write, whichever door it enters (the panel, the
-- app, /api/v1 or /mcp/admin). The row exists before the use case runs:
-- claim -> execute -> complete. A process that dies between the claim and the
-- completion leaves a `pending` row, which is visible evidence instead of a
-- silent gap; an irreversible action claims a `previewed` row and transitions
-- it when the confirmation arrives.
--
-- Additive: no existing table is touched. Server-internal, like 0047 and 0049:
-- RLS is enabled with no policy, and anon/authenticated lose every privilege,
-- so only the service pool reads or writes it.
--
-- Retention: 365 days (ADR 0011). The window lives in one constant in the
-- store (`ADMIN_ACTION_RETENTION_DAYS`) and every claim prunes by range over
-- `admin_actions_created_idx`, like 0047 does for idempotency. Unresolved rows
-- (`previewed`/`pending`) are never pruned: an unanswered action is evidence.

create table public.admin_actions (
  id            uuid primary key default gen_random_uuid(),
  -- Who: a session, an instance key, a delegated key or an OAuth client.
  actor_kind    text not null check (actor_kind in ('session', 'service', 'delegated', 'oauth')),
  actor_id      text not null,
  actor_role    text check (actor_role in ('admin', 'super_admin')),
  -- What: the stable <resource>.<verb> code, and the module when it belongs to one.
  action        text not null,
  module_key    text,
  target_kind   text,
  target_id     text,
  payload_hash  text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  -- Where and how: the door is fixed by the server, never declared by a client.
  via           text not null check (via in ('panel', 'app', 'api', 'mcp')),
  request_id    text not null,
  -- Result: unresolved rows have no completion; resolved rows always do.
  outcome       text not null default 'pending'
                check (outcome in ('previewed', 'pending', 'succeeded', 'failed', 'denied', 'expired')),
  error_code    text,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  constraint admin_actions_completed_after_created
    check (completed_at is null or completed_at >= created_at),
  constraint admin_actions_outcome_matches_completion
    check ((outcome in ('previewed', 'pending')) = (completed_at is null))
);

comment on table public.admin_actions is
  'Audit of every administration write: who, what, on what and with which result. Stores no payload, only its hash; retained 365 days.';
comment on column public.admin_actions.payload_hash is
  'sha256 of the canonical payload (the same fingerprintOf as api_idempotency): the value cannot be reconstructed and no PII rests here.';
comment on column public.admin_actions.outcome is
  'previewed/pending are unresolved; succeeded/failed/denied/expired carry completed_at.';
comment on column public.admin_actions.via is
  'The door the write entered through, fixed by the server: panel and app are in-process, the Android app and third parties use api, MCP uses mcp.';

-- One reader per index: the panel list (created_at), one action's history
-- (action), "what happened to this person or module" (target), and the rows a
-- process left unresolved (partial).
create index admin_actions_created_idx on public.admin_actions (created_at desc);
create index admin_actions_action_idx on public.admin_actions (action, created_at desc);
create index admin_actions_target_idx on public.admin_actions (target_kind, target_id, created_at desc);
create index admin_actions_open_idx on public.admin_actions (created_at)
  where outcome in ('previewed', 'pending');

alter table public.admin_actions enable row level security;

-- Supabase's bootstrap grants ALL on new public tables to anon/authenticated
-- through default privileges; 0018 pinned that matrix, and a table created
-- after it inherits them again unless it says otherwise (same as 0047/0049).
revoke all on public.admin_actions from anon, authenticated;
grant all on public.admin_actions to service_role;
