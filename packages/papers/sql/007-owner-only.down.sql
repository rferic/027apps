-- Reverse 007-owner-only.sql: restore the 1.5.0 household/private visibility
-- model, its views, policies, widget bodies and demo seed, then drop the
-- owner columns. Rows whose visibility is not known default to `household`
-- exactly as the 1.5.0 column default did; the 1.5.0 data owners come back as
-- the `created_by` / `user_id` metadata they already had.

alter table papers
  add column visibility text not null default 'household'
    check (visibility in ('household', 'private'));

create or replace function widget_metric(uid uuid) returns jsonb
language sql
stable
as $$
  with counts as (
    select
      count(*) filter (
        where d.archived_at is null
          and d.expires_on is not null
          and d.expires_on >= current_date
          and d.expires_on <= current_date + 60
      ) as in_window,
      count(*) filter (
        where d.archived_at is null and d.state = 'in_progress'
      ) as in_progress,
      count(*) filter (
        where d.archived_at is null
          and d.expires_on is not null
          and d.expires_on < current_date
      ) as expired
    from module_papers.papers d
    join module_papers.paper_holders h on h.id = d.holder_id
    where d.visibility = 'household'
       or h.user_id = uid
  )
  select jsonb_build_object(
    'value', in_window,
    'label', 'Renewals in window',
    'detail', 'In progress {in_progress} · Expired {expired}',
    'params', jsonb_build_object('in_progress', in_progress, 'expired', expired)
  )
  from counts;
$$;

create or replace function widget_summary(uid uuid) returns jsonb
language sql
stable
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'value', d.expires_on - current_date,
        'label', 'Next renewal',
        'detail', c.label
      )
      from module_papers.papers d
      join module_papers.paper_holders h on h.id = d.holder_id
      join module_papers.paper_categories c on c.key = d.category_key
      where d.archived_at is null
        and d.expires_on is not null
        and d.expires_on >= current_date
        and (d.visibility = 'household' or h.user_id = uid)
      order by d.expires_on asc, d.id asc
      limit 1
    ),
    jsonb_build_object('value', 0, 'label', 'No expiry date')
  );
$$;

create or replace function seed_demo(ids jsonb) returns jsonb
language plpgsql
as $$
declare
  ana uuid := (ids -> 'users' -> 0 ->> 'id')::uuid;
  luis uuid := (ids -> 'users' -> 1 ->> 'id')::uuid;
  marta uuid := (ids -> 'users' -> 2 ->> 'id')::uuid;
  existing uuid;
  ana_holder uuid;
  luis_holder uuid;
  marta_holder uuid;
  dni_id uuid;
  inspection_id uuid;
  insurance_id uuid;
  documents_created int := 0;
  holders_created int := 0;
  renewals_created int := 0;
begin
  if ana is null then
    return jsonb_build_object('documents', 0, 'holders', 0, 'renewals', 0);
  end if;

  select d.id into existing
    from module_papers.papers d
    join module_papers.paper_holders h on h.id = d.holder_id
   where d.subject = 'Demo · Identity card'
     and h.display_name = 'Ana Demo'
   limit 1;
  if existing is not null then
    return jsonb_build_object('documents', 0, 'holders', 0, 'renewals', 0);
  end if;

  insert into module_papers.paper_holders
    (display_name, user_id, created_by, created_at, updated_at)
  values
    ('Ana Demo', ana, ana, now(), now()),
    ('Luis Demo', luis, ana, now(), now()),
    ('Marta Demo', marta, ana, now(), now());

  select id into ana_holder
    from module_papers.paper_holders
   where display_name = 'Ana Demo' and archived_at is null;
  select id into luis_holder
    from module_papers.paper_holders
   where display_name = 'Luis Demo' and archived_at is null;
  select id into marta_holder
    from module_papers.paper_holders
   where display_name = 'Marta Demo' and archived_at is null;
  holders_created := 3;

  insert into module_papers.papers
    (holder_id, category_key, subject, issuer, issued_on, expires_on,
     state, visibility, created_by, updated_by, created_at, updated_at)
  values
    (ana_holder, 'personal.dni', 'Demo · Identity card', 'Demo',
     current_date - 365, current_date + 45, 'pending', 'household',
     ana, ana, now(), now())
  returning id into dni_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (holder_id, category_key, subject, issuer, issued_on, expires_on,
     state, visibility, created_by, updated_by, created_at, updated_at)
  values
    (luis_holder, 'vehicle.inspection', 'Demo · Vehicle inspection', 'Demo',
     current_date - 355, current_date + 12, 'pending', 'household',
     ana, ana, now(), now())
  returning id into inspection_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (holder_id, category_key, subject, issuer, issued_on, expires_on,
     state, visibility, renewed_at, created_by, updated_by, created_at, updated_at)
  values
    (marta_holder, 'travel.travel_insurance', 'Demo · Travel insurance', 'Demo',
     current_date - 350, current_date + 200, 'renewed', 'household',
     now() - interval '20 days', ana, ana, now(), now())
  returning id into insurance_id;
  documents_created := documents_created + 1;

  insert into module_papers.paper_renewals
    (document_id, expires_before, expires_after, started_on, finished_on,
     actor_id, created_at)
  values
    (insurance_id, current_date - 15, current_date + 200,
     current_date - 25, current_date - 20, ana, now() - interval '20 days');
  renewals_created := 1;

  return jsonb_build_object(
    'documents', documents_created,
    'holders', holders_created,
    'renewals', renewals_created
  );
end;
$$;

create or replace function clear_demo() returns jsonb
language plpgsql
as $$
declare
  documents_removed int;
  holders_removed int;
begin
  delete from module_papers.papers
   where subject in (
     'Demo · Identity card',
     'Demo · Vehicle inspection',
     'Demo · Travel insurance'
   );
  get diagnostics documents_removed = row_count;

  delete from module_papers.paper_holders h
   where h.display_name in ('Ana Demo', 'Luis Demo', 'Marta Demo')
     and not exists (
       select 1 from module_papers.papers d where d.holder_id = h.id
     );
  get diagnostics holders_removed = row_count;

  return jsonb_build_object(
    'documents', documents_removed,
    'holders', holders_removed
  );
end;
$$;

drop policy if exists papers_read on papers;
drop policy if exists paper_holders_read on paper_holders;
drop policy if exists paper_renewals_read on paper_renewals;
drop policy if exists paper_event_links_read on paper_event_links;
drop view if exists my_papers cascade;
drop view if exists my_paper_holders cascade;

create view my_paper_holders as
  select h.id
    from paper_holders h
   where h.user_id = public.core_current_user_id();

create view my_papers as
  select d.id, d.holder_id, d.visibility
    from papers d
   where d.visibility = 'household'
      or d.holder_id in (select id from my_paper_holders);

create policy paper_holders_read on paper_holders
  for select to authenticated
  using (true);

create policy papers_read on papers
  for select to authenticated
  using (visibility = 'household' or holder_id in (select id from my_paper_holders));

create policy paper_renewals_read on paper_renewals
  for select to authenticated
  using (document_id in (select id from my_papers));

create policy paper_event_links_read on paper_event_links
  for select to authenticated
  using (document_id in (select id from my_papers));

drop index if exists papers_owner;
alter table papers drop column owner_id;

-- Restore the instance-wide active holder name index of 1.5.0.
drop index if exists paper_holders_active_name;
create unique index paper_holders_active_name
  on paper_holders (lower(btrim(display_name))) where archived_at is null;

drop index if exists paper_holders_owner;
alter table paper_holders drop column owner_id;
