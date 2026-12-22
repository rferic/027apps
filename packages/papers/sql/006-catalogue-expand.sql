-- Papers 1.5.0 — expanded closed category catalogue (10 groups, 38 categories).
--
-- The owner approved expanding the closed catalogue from 5 groups x 17
-- categories to 10 groups x 38 categories. Migration 001-init.sql stays as the
-- historical 1.4.0 seed; this migration transforms it in place:
--
--   * inserts every final category that is missing (the 21 brand-new keys and
--     the 5 targets of the moved keys);
--   * remaps documents and the demo seed from the 5 moved keys to their new
--     group/key: personal.health_card -> health.health_card,
--     personal.vaccination_certificate -> health.vaccination_certificate,
--     health_travel.medical_insurance -> health.medical_insurance,
--     health_travel.visa -> travel.visa and
--     health_travel.travel_insurance -> travel.travel_insurance;
--   * drops the five old keys once no document references them;
--   * aligns labels, group_key, sort_order and is_fallback for every final row;
--   * keeps other.other as the single fallback category, always present.
--
-- seed_demo is replaced so fresh installs seed the travel insurance document
-- under travel.travel_insurance; 006-catalogue-expand.down.sql restores the
-- 1.4.0 function body.

-- BEGIN GENERATED CATALOGUE SEED
-- Final catalogue (10 groups, 38 categories): insert missing rows, remap
-- documents whose category key moved, drop the five old keys, then align
-- every final row (labels, sort order and fallback flag).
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
select 'personal.birth_certificate', 'personal', 'Birth certificate', 4, false
where not exists (select 1 from paper_categories where key = 'personal.birth_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.marriage_certificate', 'personal', 'Marriage certificate', 5, false
where not exists (select 1 from paper_categories where key = 'personal.marriage_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'personal.criminal_record', 'personal', 'Criminal record certificate', 6, false
where not exists (select 1 from paper_categories where key = 'personal.criminal_record');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.family_book', 'family', 'Family book', 7, false
where not exists (select 1 from paper_categories where key = 'family.family_book');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.custody', 'family', 'Custody or guardianship', 8, false
where not exists (select 1 from paper_categories where key = 'family.custody');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.minor_travel_permit', 'family', 'Minor travel permit', 9, false
where not exists (select 1 from paper_categories where key = 'family.minor_travel_permit');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.school_scholarship', 'family', 'School scholarship or aid', 10, false
where not exists (select 1 from paper_categories where key = 'family.school_scholarship');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.health_card', 'health', 'Health card', 11, false
where not exists (select 1 from paper_categories where key = 'health.health_card');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.vaccination_certificate', 'health', 'Vaccination certificate', 12, false
where not exists (select 1 from paper_categories where key = 'health.vaccination_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.medical_insurance', 'health', 'Medical insurance', 13, false
where not exists (select 1 from paper_categories where key = 'health.medical_insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.medical_report', 'health', 'Medical report', 14, false
where not exists (select 1 from paper_categories where key = 'health.medical_report');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.employment_contract', 'work', 'Employment contract', 15, false
where not exists (select 1 from paper_categories where key = 'work.employment_contract');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.payslip', 'work', 'Payslip', 16, false
where not exists (select 1 from paper_categories where key = 'work.payslip');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.work_history', 'work', 'Work history report', 17, false
where not exists (select 1 from paper_categories where key = 'work.work_history');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.employer_certificate', 'work', 'Employer certificate', 18, false
where not exists (select 1 from paper_categories where key = 'work.employer_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.severance', 'work', 'Severance settlement', 19, false
where not exists (select 1 from paper_categories where key = 'work.severance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.tax_return', 'work', 'Income tax return', 20, false
where not exists (select 1 from paper_categories where key = 'work.tax_return');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.deed', 'home', 'Title deed', 21, false
where not exists (select 1 from paper_categories where key = 'home.deed');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.lease', 'home', 'Lease agreement', 22, false
where not exists (select 1 from paper_categories where key = 'home.lease');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.insurance', 'home', 'Home insurance', 23, false
where not exists (select 1 from paper_categories where key = 'home.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.energy_certificate', 'home', 'Energy certificate', 24, false
where not exists (select 1 from paper_categories where key = 'home.energy_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.mortgage', 'home', 'Mortgage', 25, false
where not exists (select 1 from paper_categories where key = 'home.mortgage');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.registration', 'vehicle', 'Vehicle registration', 26, false
where not exists (select 1 from paper_categories where key = 'vehicle.registration');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.inspection', 'vehicle', 'Vehicle inspection', 27, false
where not exists (select 1 from paper_categories where key = 'vehicle.inspection');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.insurance', 'vehicle', 'Vehicle insurance', 28, false
where not exists (select 1 from paper_categories where key = 'vehicle.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.bill_of_sale', 'vehicle', 'Bill of sale', 29, false
where not exists (select 1 from paper_categories where key = 'vehicle.bill_of_sale');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'education.degree', 'education', 'Academic degree', 30, false
where not exists (select 1 from paper_categories where key = 'education.degree');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'education.academic_certificate', 'education', 'Academic certificate', 31, false
where not exists (select 1 from paper_categories where key = 'education.academic_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'education.enrollment', 'education', 'Enrolment', 32, false
where not exists (select 1 from paper_categories where key = 'education.enrollment');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'travel.visa', 'travel', 'Visa', 33, false
where not exists (select 1 from paper_categories where key = 'travel.visa');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'travel.travel_insurance', 'travel', 'Travel insurance', 34, false
where not exists (select 1 from paper_categories where key = 'travel.travel_insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'travel.booking', 'travel', 'Travel booking', 35, false
where not exists (select 1 from paper_categories where key = 'travel.booking');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'pets.vet_record', 'pets', 'Veterinary record', 36, false
where not exists (select 1 from paper_categories where key = 'pets.vet_record');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'pets.insurance', 'pets', 'Pet insurance', 37, false
where not exists (select 1 from paper_categories where key = 'pets.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'other.other', 'other', 'Other', 38, true
where not exists (select 1 from paper_categories where key = 'other.other');

-- Documents in a renamed category keep their meaning across the move.
update papers set category_key = 'health.health_card' where category_key = 'personal.health_card';
update papers set category_key = 'health.vaccination_certificate' where category_key = 'personal.vaccination_certificate';
update papers set category_key = 'health.medical_insurance' where category_key = 'health_travel.medical_insurance';
update papers set category_key = 'travel.visa' where category_key = 'health_travel.visa';
update papers set category_key = 'travel.travel_insurance' where category_key = 'health_travel.travel_insurance';

-- The five old keys are no longer referenced after the remap.
delete from paper_categories
 where key in ('personal.health_card', 'personal.vaccination_certificate', 'health_travel.medical_insurance', 'health_travel.visa', 'health_travel.travel_insurance');

-- Align the kept and inserted rows with the generated catalogue.
update paper_categories c
   set group_key = v.group_key,
       label = v.label,
       sort_order = v.sort_order,
       is_fallback = v.is_fallback
  from (values
  ('personal.dni', 'personal', 'Identity card', 1, false),
  ('personal.passport', 'personal', 'Passport', 2, false),
  ('personal.driving_licence', 'personal', 'Driving licence', 3, false),
  ('personal.birth_certificate', 'personal', 'Birth certificate', 4, false),
  ('personal.marriage_certificate', 'personal', 'Marriage certificate', 5, false),
  ('personal.criminal_record', 'personal', 'Criminal record certificate', 6, false),
  ('family.family_book', 'family', 'Family book', 7, false),
  ('family.custody', 'family', 'Custody or guardianship', 8, false),
  ('family.minor_travel_permit', 'family', 'Minor travel permit', 9, false),
  ('family.school_scholarship', 'family', 'School scholarship or aid', 10, false),
  ('health.health_card', 'health', 'Health card', 11, false),
  ('health.vaccination_certificate', 'health', 'Vaccination certificate', 12, false),
  ('health.medical_insurance', 'health', 'Medical insurance', 13, false),
  ('health.medical_report', 'health', 'Medical report', 14, false),
  ('work.employment_contract', 'work', 'Employment contract', 15, false),
  ('work.payslip', 'work', 'Payslip', 16, false),
  ('work.work_history', 'work', 'Work history report', 17, false),
  ('work.employer_certificate', 'work', 'Employer certificate', 18, false),
  ('work.severance', 'work', 'Severance settlement', 19, false),
  ('work.tax_return', 'work', 'Income tax return', 20, false),
  ('home.deed', 'home', 'Title deed', 21, false),
  ('home.lease', 'home', 'Lease agreement', 22, false),
  ('home.insurance', 'home', 'Home insurance', 23, false),
  ('home.energy_certificate', 'home', 'Energy certificate', 24, false),
  ('home.mortgage', 'home', 'Mortgage', 25, false),
  ('vehicle.registration', 'vehicle', 'Vehicle registration', 26, false),
  ('vehicle.inspection', 'vehicle', 'Vehicle inspection', 27, false),
  ('vehicle.insurance', 'vehicle', 'Vehicle insurance', 28, false),
  ('vehicle.bill_of_sale', 'vehicle', 'Bill of sale', 29, false),
  ('education.degree', 'education', 'Academic degree', 30, false),
  ('education.academic_certificate', 'education', 'Academic certificate', 31, false),
  ('education.enrollment', 'education', 'Enrolment', 32, false),
  ('travel.visa', 'travel', 'Visa', 33, false),
  ('travel.travel_insurance', 'travel', 'Travel insurance', 34, false),
  ('travel.booking', 'travel', 'Travel booking', 35, false),
  ('pets.vet_record', 'pets', 'Veterinary record', 36, false),
  ('pets.insurance', 'pets', 'Pet insurance', 37, false),
  ('other.other', 'other', 'Other', 38, true)
  ) as v(key, group_key, label, sort_order, is_fallback)
 where c.key = v.key;
-- END GENERATED CATALOGUE SEED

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
