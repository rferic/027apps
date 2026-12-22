-- Reverse 006-catalogue-expand.sql: restore the 1.4.0 closed catalogue
-- (5 groups, 17 categories, other.other fallback) and the 1.4.0 seed_demo.
--
-- Rollback policy with data: documents can already reference categories that
-- only exist in 1.5.0. The FK papers.category_key -> paper_categories(key)
-- uses `on delete restrict`, so dropping the new rows blindly would fail and
-- abort the downgrade. The down migration is lossless for the five categories
-- that have a 1.4.0 equivalent (their keys map back) and coherently reassigns
-- documents on the 21 categories with no 1.4.0 equivalent to `other.other`
-- (the fallback that always exists) before deleting the extra rows. No
-- document is deleted and no other table is touched.

insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.dni', 'personal', 'Identity card', 1, false
where not exists (select 1 from paper_categories where key = 'personal.dni');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.passport', 'personal', 'Passport', 2, false
where not exists (select 1 from paper_categories where key = 'personal.passport');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.driving_licence', 'personal', 'Driving licence', 3, false
where not exists (select 1 from paper_categories where key = 'personal.driving_licence');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.health_card', 'personal', 'Health card', 4, false
where not exists (select 1 from paper_categories where key = 'personal.health_card');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.vaccination_certificate', 'personal', 'Vaccination certificate', 5, false
where not exists (select 1 from paper_categories where key = 'personal.vaccination_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.inspection', 'vehicle', 'Vehicle inspection', 6, false
where not exists (select 1 from paper_categories where key = 'vehicle.inspection');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.insurance', 'vehicle', 'Vehicle insurance', 7, false
where not exists (select 1 from paper_categories where key = 'vehicle.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.registration', 'vehicle', 'Vehicle registration', 8, false
where not exists (select 1 from paper_categories where key = 'vehicle.registration');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.bill_of_sale', 'vehicle', 'Bill of sale', 9, false
where not exists (select 1 from paper_categories where key = 'vehicle.bill_of_sale');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.insurance', 'home', 'Home insurance', 10, false
where not exists (select 1 from paper_categories where key = 'home.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.lease', 'home', 'Lease agreement', 11, false
where not exists (select 1 from paper_categories where key = 'home.lease');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.deed', 'home', 'Title deed', 12, false
where not exists (select 1 from paper_categories where key = 'home.deed');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.energy_certificate', 'home', 'Energy certificate', 13, false
where not exists (select 1 from paper_categories where key = 'home.energy_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health_travel.travel_insurance', 'health_travel', 'Travel insurance', 14, false
where not exists (select 1 from paper_categories where key = 'health_travel.travel_insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health_travel.visa', 'health_travel', 'Visa', 15, false
where not exists (select 1 from paper_categories where key = 'health_travel.visa');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health_travel.medical_insurance', 'health_travel', 'Medical insurance', 16, false
where not exists (select 1 from paper_categories where key = 'health_travel.medical_insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'other.other', 'other', 'Other', 17, true
where not exists (select 1 from paper_categories where key = 'other.other');

-- The five moved categories map back to their 1.4.0 keys.
update papers set category_key = 'personal.health_card' where category_key = 'health.health_card';
update papers set category_key = 'personal.vaccination_certificate' where category_key = 'health.vaccination_certificate';
update papers set category_key = 'health_travel.medical_insurance' where category_key = 'health.medical_insurance';
update papers set category_key = 'health_travel.visa' where category_key = 'travel.visa';
update papers set category_key = 'health_travel.travel_insurance' where category_key = 'travel.travel_insurance';

-- Documents on categories with no 1.4.0 equivalent fall back to other.other.
update papers
   set category_key = 'other.other'
 where category_key not in (
   'personal.dni', 'personal.passport', 'personal.driving_licence',
   'personal.health_card', 'personal.vaccination_certificate',
   'vehicle.inspection', 'vehicle.insurance', 'vehicle.registration',
   'vehicle.bill_of_sale', 'home.insurance', 'home.lease', 'home.deed',
   'home.energy_certificate', 'health_travel.travel_insurance',
   'health_travel.visa', 'health_travel.medical_insurance', 'other.other'
 );

delete from paper_categories
 where key not in (
   'personal.dni', 'personal.passport', 'personal.driving_licence',
   'personal.health_card', 'personal.vaccination_certificate',
   'vehicle.inspection', 'vehicle.insurance', 'vehicle.registration',
   'vehicle.bill_of_sale', 'home.insurance', 'home.lease', 'home.deed',
   'home.energy_certificate', 'health_travel.travel_insurance',
   'health_travel.visa', 'health_travel.medical_insurance', 'other.other'
 );

update paper_categories c
   set group_key = v.group_key,
       label = v.label,
       sort_order = v.sort_order,
       is_fallback = v.is_fallback
  from (values
    ('personal.dni', 'personal', 'Identity card', 1, false),
    ('personal.passport', 'personal', 'Passport', 2, false),
    ('personal.driving_licence', 'personal', 'Driving licence', 3, false),
    ('personal.health_card', 'personal', 'Health card', 4, false),
    ('personal.vaccination_certificate', 'personal', 'Vaccination certificate', 5, false),
    ('vehicle.inspection', 'vehicle', 'Vehicle inspection', 6, false),
    ('vehicle.insurance', 'vehicle', 'Vehicle insurance', 7, false),
    ('vehicle.registration', 'vehicle', 'Vehicle registration', 8, false),
    ('vehicle.bill_of_sale', 'vehicle', 'Bill of sale', 9, false),
    ('home.insurance', 'home', 'Home insurance', 10, false),
    ('home.lease', 'home', 'Lease agreement', 11, false),
    ('home.deed', 'home', 'Title deed', 12, false),
    ('home.energy_certificate', 'home', 'Energy certificate', 13, false),
    ('health_travel.travel_insurance', 'health_travel', 'Travel insurance', 14, false),
    ('health_travel.visa', 'health_travel', 'Visa', 15, false),
    ('health_travel.medical_insurance', 'health_travel', 'Medical insurance', 16, false),
    ('other.other', 'other', 'Other', 17, true)
  ) as v(key, group_key, label, sort_order, is_fallback)
 where c.key = v.key;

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
    (marta_holder, 'health_travel.travel_insurance', 'Demo · Travel insurance', 'Demo',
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
