-- Papers 1.8.0 — document title, per-cycle renewal numbers and Card category.
--
-- `title` is the document's name shown in lists, search and widgets. Existing
-- rows stored that name in `subject`; `title` is backfilled from `subject` and
-- `subject` is cleared so it can carry the new meaning (the person or asset
-- the document belongs to). `title` is optional (trimmed 1..120) and clients
-- fall back to the localized category label when it is null.
--
-- `paper_renewals.number_last4` snapshots the last four characters of the
-- number in effect for that cycle. Finishing a renewal may replace the number
-- (updating `paper_numbers` and `papers.number_last4`) or keep it; existing
-- cycles inherit the document's current `number_last4` as the best available
-- snapshot. Full old numbers are never stored per cycle.
--
-- The closed catalogue gains `personal.card` (Card / Tarjeta) in the personal
-- group, aligned to 39 rows. Widgets and demo hooks read `title` (falling back
-- to the category label) and match demo rows by title. RLS is unchanged.

alter table papers
  add column title text check (title is null or length(btrim(title)) between 1 and 120);

update papers
   set title = btrim(subject),
       subject = null
 where subject is not null;

alter table paper_renewals
  add column number_last4 text check (number_last4 is null or length(number_last4) between 1 and 4);

update paper_renewals r
   set number_last4 = d.number_last4
  from papers d
 where d.id = r.document_id
   and r.number_last4 is null
   and d.number_last4 is not null;

-- BEGIN GENERATED CATALOGUE SEED
-- Final catalogue (10 groups, 39 categories): insert missing rows, then
-- align every row (labels, group key, sort order and fallback flag).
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
select 'personal.card', 'personal', 'Card', 7, false
where not exists (select 1 from paper_categories where key = 'personal.card');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.family_book', 'family', 'Family book', 8, false
where not exists (select 1 from paper_categories where key = 'family.family_book');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.custody', 'family', 'Custody or guardianship', 9, false
where not exists (select 1 from paper_categories where key = 'family.custody');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.minor_travel_permit', 'family', 'Minor travel permit', 10, false
where not exists (select 1 from paper_categories where key = 'family.minor_travel_permit');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'family.school_scholarship', 'family', 'School scholarship or aid', 11, false
where not exists (select 1 from paper_categories where key = 'family.school_scholarship');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.health_card', 'health', 'Health card', 12, false
where not exists (select 1 from paper_categories where key = 'health.health_card');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.vaccination_certificate', 'health', 'Vaccination certificate', 13, false
where not exists (select 1 from paper_categories where key = 'health.vaccination_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.medical_insurance', 'health', 'Medical insurance', 14, false
where not exists (select 1 from paper_categories where key = 'health.medical_insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'health.medical_report', 'health', 'Medical report', 15, false
where not exists (select 1 from paper_categories where key = 'health.medical_report');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.employment_contract', 'work', 'Employment contract', 16, false
where not exists (select 1 from paper_categories where key = 'work.employment_contract');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.payslip', 'work', 'Payslip', 17, false
where not exists (select 1 from paper_categories where key = 'work.payslip');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.work_history', 'work', 'Work history report', 18, false
where not exists (select 1 from paper_categories where key = 'work.work_history');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.employer_certificate', 'work', 'Employer certificate', 19, false
where not exists (select 1 from paper_categories where key = 'work.employer_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.severance', 'work', 'Severance settlement', 20, false
where not exists (select 1 from paper_categories where key = 'work.severance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'work.tax_return', 'work', 'Income tax return', 21, false
where not exists (select 1 from paper_categories where key = 'work.tax_return');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.deed', 'home', 'Title deed', 22, false
where not exists (select 1 from paper_categories where key = 'home.deed');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.lease', 'home', 'Lease agreement', 23, false
where not exists (select 1 from paper_categories where key = 'home.lease');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.insurance', 'home', 'Home insurance', 24, false
where not exists (select 1 from paper_categories where key = 'home.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.energy_certificate', 'home', 'Energy certificate', 25, false
where not exists (select 1 from paper_categories where key = 'home.energy_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'home.mortgage', 'home', 'Mortgage', 26, false
where not exists (select 1 from paper_categories where key = 'home.mortgage');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.registration', 'vehicle', 'Vehicle registration', 27, false
where not exists (select 1 from paper_categories where key = 'vehicle.registration');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.inspection', 'vehicle', 'Vehicle inspection', 28, false
where not exists (select 1 from paper_categories where key = 'vehicle.inspection');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.insurance', 'vehicle', 'Vehicle insurance', 29, false
where not exists (select 1 from paper_categories where key = 'vehicle.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'vehicle.bill_of_sale', 'vehicle', 'Bill of sale', 30, false
where not exists (select 1 from paper_categories where key = 'vehicle.bill_of_sale');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'education.degree', 'education', 'Academic degree', 31, false
where not exists (select 1 from paper_categories where key = 'education.degree');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'education.academic_certificate', 'education', 'Academic certificate', 32, false
where not exists (select 1 from paper_categories where key = 'education.academic_certificate');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'education.enrollment', 'education', 'Enrolment', 33, false
where not exists (select 1 from paper_categories where key = 'education.enrollment');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'travel.visa', 'travel', 'Visa', 34, false
where not exists (select 1 from paper_categories where key = 'travel.visa');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'travel.travel_insurance', 'travel', 'Travel insurance', 35, false
where not exists (select 1 from paper_categories where key = 'travel.travel_insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'travel.booking', 'travel', 'Travel booking', 36, false
where not exists (select 1 from paper_categories where key = 'travel.booking');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'pets.vet_record', 'pets', 'Veterinary record', 37, false
where not exists (select 1 from paper_categories where key = 'pets.vet_record');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'pets.insurance', 'pets', 'Pet insurance', 38, false
where not exists (select 1 from paper_categories where key = 'pets.insurance');
insert into paper_categories (key, group_key, label, sort_order, is_fallback)
select 'other.other', 'other', 'Other', 39, true
where not exists (select 1 from paper_categories where key = 'other.other');

-- Align every row with the generated catalogue.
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
  ('personal.card', 'personal', 'Card', 7, false),
  ('family.family_book', 'family', 'Family book', 8, false),
  ('family.custody', 'family', 'Custody or guardianship', 9, false),
  ('family.minor_travel_permit', 'family', 'Minor travel permit', 10, false),
  ('family.school_scholarship', 'family', 'School scholarship or aid', 11, false),
  ('health.health_card', 'health', 'Health card', 12, false),
  ('health.vaccination_certificate', 'health', 'Vaccination certificate', 13, false),
  ('health.medical_insurance', 'health', 'Medical insurance', 14, false),
  ('health.medical_report', 'health', 'Medical report', 15, false),
  ('work.employment_contract', 'work', 'Employment contract', 16, false),
  ('work.payslip', 'work', 'Payslip', 17, false),
  ('work.work_history', 'work', 'Work history report', 18, false),
  ('work.employer_certificate', 'work', 'Employer certificate', 19, false),
  ('work.severance', 'work', 'Severance settlement', 20, false),
  ('work.tax_return', 'work', 'Income tax return', 21, false),
  ('home.deed', 'home', 'Title deed', 22, false),
  ('home.lease', 'home', 'Lease agreement', 23, false),
  ('home.insurance', 'home', 'Home insurance', 24, false),
  ('home.energy_certificate', 'home', 'Energy certificate', 25, false),
  ('home.mortgage', 'home', 'Mortgage', 26, false),
  ('vehicle.registration', 'vehicle', 'Vehicle registration', 27, false),
  ('vehicle.inspection', 'vehicle', 'Vehicle inspection', 28, false),
  ('vehicle.insurance', 'vehicle', 'Vehicle insurance', 29, false),
  ('vehicle.bill_of_sale', 'vehicle', 'Bill of sale', 30, false),
  ('education.degree', 'education', 'Academic degree', 31, false),
  ('education.academic_certificate', 'education', 'Academic certificate', 32, false),
  ('education.enrollment', 'education', 'Enrolment', 33, false),
  ('travel.visa', 'travel', 'Visa', 34, false),
  ('travel.travel_insurance', 'travel', 'Travel insurance', 35, false),
  ('travel.booking', 'travel', 'Travel booking', 36, false),
  ('pets.vet_record', 'pets', 'Veterinary record', 37, false),
  ('pets.insurance', 'pets', 'Pet insurance', 38, false),
  ('other.other', 'other', 'Other', 39, true)
  ) as v(key, group_key, label, sort_order, is_fallback)
 where c.key = v.key;
-- END GENERATED CATALOGUE SEED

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
        'detail', coalesce(nullif(btrim(d.title), ''), c.label)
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
   where d.title = 'Demo · Identity card'
     and d.owner_id is not distinct from ana_owner
   limit 1;
  if existing is not null then
    return jsonb_build_object('documents', 0, 'renewals', 0);
  end if;

  insert into module_papers.papers
    (category_key, title, issuer, issued_on, expires_on,
     state, owner_id, created_by, updated_by, created_at, updated_at)
  values
    ('personal.dni', 'Demo · Identity card', 'Demo',
     current_date - 365, current_date + 45, 'pending',
     ana_owner, ana_owner, ana_owner, now(), now())
  returning id into dni_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (category_key, title, issuer, issued_on, expires_on,
     state, owner_id, created_by, updated_by, created_at, updated_at)
  values
    ('vehicle.inspection', 'Demo · Vehicle inspection', 'Demo',
     current_date - 355, current_date + 12, 'pending',
     luis_owner, luis_owner, luis_owner, now(), now())
  returning id into inspection_id;
  documents_created := documents_created + 1;

  insert into module_papers.papers
    (category_key, title, issuer, issued_on, expires_on,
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
   where title in (
     'Demo · Identity card',
     'Demo · Vehicle inspection',
     'Demo · Travel insurance'
   );
  get diagnostics documents_removed = row_count;

  return jsonb_build_object('documents', documents_removed);
end;
$$;
