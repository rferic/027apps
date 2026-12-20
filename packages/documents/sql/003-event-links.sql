-- Documents 1.2.0 (spec 2026-12-14 §2.3, §4.2, §7): the event bridge link
-- table and the per-document alerts switch.
--
-- `document_event_links` is the module's own projection of the link to the
-- events module (a port, never a cross-schema FK): `record_id` copies the
-- document id so a pending removal survives the document being deleted, while
-- `document_id` follows it and becomes null on delete. `synced_expires_on` is
-- the reconciliation signal (never `updated_at`), and `removal_requested_at`
-- / `dismissed_at` describe pending removals and user-dismissed events.
--
-- `documents.alerts_enabled` is the opt-in switches: off at birth and refused
-- without an expiry date by the check. No job or notice table is added: the
-- event is the only notifier and the switch only controls that event.
-- RLS: authenticated callers only read links of visible documents; writes
-- come exclusively through the service-role use cases.

alter table documents
  add column alerts_enabled boolean not null default false,
  add constraint documents_alerts_require_expiry
    check (not alerts_enabled or expires_on is not null);

create table document_event_links (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null unique,
  document_id uuid unique references documents(id) on delete set null,
  source_field text not null default 'expires_on'
    check (source_field in ('expires_on')),
  synced_expires_on date,
  removal_requested_at timestamptz,
  dismissed_at timestamptz,
  last_error text check (last_error is null or length(btrim(last_error)) between 1 and 120),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index document_event_links_pending_removal
  on document_event_links (removal_requested_at)
  where removal_requested_at is not null;

alter table document_event_links enable row level security;

create policy document_event_links_read on document_event_links
  for select to authenticated
  using (document_id in (select id from my_documents));
