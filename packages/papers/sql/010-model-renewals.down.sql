-- Reverse 010-model-renewals.sql to 1.7.0.
--
-- Restores the 1.7.0 widgets and demo hooks (category-label detail and
-- subject-based demo documents), removes `personal.card` (reassigning any
-- documents on it to `other.other` and renumbering the 38-row catalogue),
-- restores `subject` from `title`/`subject` so 1.7.0 keeps the document's name
-- (truncated to the old 60-character limit) and drops the new columns. No
-- document, number or renewal row is deleted.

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
    where d.owner_id = uid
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
      join module_papers.paper_categories c on c.key = d.category_key
      where d.archived_at is null
        and d.expires_on is not null
        and d.expires_on >= current_date
        and d.owner_id = uid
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
  operator_id uuid := nullif(ids ->> 'operator_id', '')::uuid;
  ana_owner uuid := coalesce(operator_id, ana);
  luis_owner uuid := coalesce(operator_id, luis);
  marta_owner uuid := coalesce(operator_id, marta);
  existing uuid;
  dni_id uuid;
  inspection_id uuid;
  insurance_id uuid;
  documents_created int := 0;
  renewals_created int := 0;
begin
  if ana is null then
    return jsonb_build_object('documents', 0, 'renewals', 0);
  end if;

  select d.id into existing
    from module_papers.papers d
   where d.subject = 'Demo · Identity card'
     and d.owner_id is not distinct from ana_owner
   limit 1;
  if existing is not null then
    return jsonb_build_object('documents', 0, 'renewals', 0);
  end if;

  insert into module_papers.papers
    (category_key, subject, issuer, issued_on, expires_on,
     state, owner_id, created_by, updated_by, created_at, updated_at)
  values
    ('personal.dni', 'Demo · Identity card', 'Demo',
     current_date - 365, current_date + 45, 'pending',
     ana_owner, ana_owner, ana_owner, now(), now())
  returning id into dni_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (category_key, subject, issuer, issued_on, expires_on,
     state, owner_id, created_by, updated_by, created_at, updated_at)
  values
    ('vehicle.inspection', 'Demo · Vehicle inspection', 'Demo',
     current_date - 355, current_date + 12, 'pending',
     luis_owner, luis_owner, luis_owner, now(), now())
  returning id into inspection_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (category_key, subject, issuer, issued_on, expires_on,
     state, renewed_at, owner_id, created_by, updated_by, created_at, updated_at)
  values
    ('travel.travel_insurance', 'Demo · Travel insurance', 'Demo',
     current_date - 350, current_date + 200, 'renewed',
     now() - interval '20 days',
     marta_owner, marta_owner, marta_owner, now(), now())
  returning id into insurance_id;
  documents_created := documents_created + 1;

  insert into module_papers.paper_renewals
    (document_id, expires_before, expires_after, started_on, finished_on,
     actor_id, created_at)
  values
    (insurance_id, current_date - 15, current_date + 200,
     current_date - 25, current_date - 20, marta, now() - interval '20 days');
  renewals_created := 1;

  return jsonb_build_object(
    'documents', documents_created,
    'renewals', renewals_created
  );
end;
$$;

create or replace function clear_demo() returns jsonb
language plpgsql
as $$
declare
  documents_removed int;
begin
  delete from module_papers.papers
   where subject in (
     'Demo · Identity card',
     'Demo · Vehicle inspection',
     'Demo · Travel insurance'
   );
  get diagnostics documents_removed = row_count;

  return jsonb_build_object('documents', documents_removed);
end;
$$;

update papers
   set category_key = 'other.other'
 where category_key = 'personal.card';

delete from paper_categories where key = 'personal.card';

update paper_categories c
   set sort_order = v.sort_order
  from (
    select key, row_number() over (order by sort_order, key)::int as sort_order
      from paper_categories
  ) as v(key, sort_order)
 where c.key = v.key;

update papers
   set subject = left(btrim(coalesce(title, subject)), 60)
 where title is not null
    or subject is not null;

alter table paper_renewals drop column number_last4;
alter table papers drop column title;
