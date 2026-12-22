-- Reverse 008-demo-operator.sql: restore the 1.6.0 seed_demo body (demo users
-- own their own holder and document; operator_id is ignored). The schema and
-- the fixed demo rows are unchanged.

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
    (display_name, user_id, owner_id, created_by, created_at, updated_at)
  values
    ('Ana Demo', ana, ana, ana, now(), now()),
    ('Luis Demo', luis, luis, luis, now(), now()),
    ('Marta Demo', marta, marta, marta, now(), now());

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
     state, owner_id, created_by, updated_by, created_at, updated_at)
  values
    (ana_holder, 'personal.dni', 'Demo · Identity card', 'Demo',
     current_date - 365, current_date + 45, 'pending',
     ana, ana, ana, now(), now())
  returning id into dni_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (holder_id, category_key, subject, issuer, issued_on, expires_on,
     state, owner_id, created_by, updated_by, created_at, updated_at)
  values
    (luis_holder, 'vehicle.inspection', 'Demo · Vehicle inspection', 'Demo',
     current_date - 355, current_date + 12, 'pending',
     luis, luis, luis, now(), now())
  returning id into inspection_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (holder_id, category_key, subject, issuer, issued_on, expires_on,
     state, renewed_at, owner_id, created_by, updated_by, created_at, updated_at)
  values
    (marta_holder, 'travel.travel_insurance', 'Demo · Travel insurance', 'Demo',
     current_date - 350, current_date + 200, 'renewed',
     now() - interval '20 days', marta, marta, marta, now(), now())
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
    'holders', holders_created,
    'renewals', renewals_created
  );
end;
$$;
