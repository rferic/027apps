-- Documents 1.1.0 (spec 2026-12-14 §4.2, §5, §8.2): renewal cycle history and
-- the daily retention job.
--
-- `document_renewals` is append-only history: `start` opens a cycle and
-- `cancel`/`finish` close it. Starting the next cycle adds a row; renewing
-- never deletes or rewrites earlier cycles, and deleting the document
-- cascades them. At most one cycle per document is open at a time.
-- RLS reads through `my_documents` (the same visibility as the document);
-- writes only come through the service-role use cases, never PostgREST.
--
-- `job_retention` runs once a day from the manifest's single job, without a
-- session: it purges the full number of any document archived for 30 days or
-- more and leaves `documents.number_last4` untouched. The 30-day window is a
-- constant in the function, never a setting, because a module job cannot read
-- the Core's settings.

create table document_renewals (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  expires_before date,
  expires_after date,
  started_on date not null,
  finished_on date,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (finished_on is null or finished_on >= started_on),
  check (
    expires_after is null
    or (finished_on is not null and expires_before is not null and expires_after > expires_before)
  )
);

create unique index document_renewals_one_open
  on document_renewals (document_id) where finished_on is null;
create index document_renewals_document_started
  on document_renewals (document_id, started_on desc);

alter table document_renewals enable row level security;

create policy document_renewals_read on document_renewals
  for select to authenticated
  using (document_id in (select id from my_documents));

create function job_retention() returns jsonb
language plpgsql
as $$
declare
  n_purged int := 0;
begin
  delete from document_numbers dn
   using documents d
   where dn.document_id = d.id
     and d.archived_at is not null
     and d.archived_at <= now() - interval '30 days';
  get diagnostics n_purged = row_count;

  return jsonb_build_object('purged', n_purged);
end
$$;
