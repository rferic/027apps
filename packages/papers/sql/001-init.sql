-- Papers 1.0.0 (spec 2026-12-14 §4): holders, the closed category
-- catalogue (5 groups and 17 categories), papers, renewal state and
-- visibility, the separate document number table and RLS.
--
-- Tables live in `module_papers` without a module prefix. Client writes
-- never come through PostgREST: the API uses service_role after checking
-- module, permission, scope and visibility. RLS is the second lock and filters
-- SELECT through the views `my_paper_holders` and `my_papers` (a policy cannot
-- read the table it protects without recursing). The category catalogue is
-- global and read-only for any authenticated caller; only this seed populates
-- it. `paper_numbers` has no policy for authenticated callers: only the
-- service-role reveal route reads it.

create table paper_categories (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  group_key text not null
    check (group_key ~ '^[a-z_]+$' and group_key = split_part(key, '.', 1)),
  label text not null check (length(btrim(label)) >= 1),
  sort_order int not null check (sort_order > 0),
  is_fallback bool not null default false,
  check (not is_fallback or key = 'other.other')
);

create unique index paper_categories_one_fallback
  on paper_categories (is_fallback) where is_fallback;
create index paper_categories_group_order
  on paper_categories (group_key, sort_order);

-- BEGIN GENERATED CATALOGUE SEED
-- Generated from docs/tasks/sprint-28-documentos/spec.md §4.8 by
-- packages/papers/scripts/generate-catalogue.mjs; edit the spec, regenerate.
insert into paper_categories (key, group_key, label, sort_order, is_fallback) values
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
  ('other.other', 'other', 'Other', 17, true);
-- END GENERATED CATALOGUE SEED

create table paper_holders (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  user_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index paper_holders_active_name
  on paper_holders (lower(btrim(display_name))) where archived_at is null;

create table papers (
  id uuid primary key default gen_random_uuid(),
  holder_id uuid not null references paper_holders(id) on delete restrict,
  category_key text not null references paper_categories(key) on delete restrict,
  subject text check (subject is null or length(btrim(subject)) between 1 and 60),
  issuer text check (issuer is null or length(btrim(issuer)) between 1 and 80),
  number_last4 text check (number_last4 is null or length(number_last4) between 1 and 4),
  issued_on date,
  expires_on date,
  state text not null default 'pending'
    check (state in ('pending', 'in_progress', 'renewed')),
  visibility text not null default 'household'
    check (visibility in ('household', 'private')),
  archived_at timestamptz,
  renewed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (issued_on is null or expires_on is null or expires_on >= issued_on),
  check (state <> 'renewed' or (expires_on is not null and renewed_at is not null)),
  check (state <> 'in_progress' or expires_on is not null)
);

create index papers_expiry_active
  on papers (expires_on) where archived_at is null and expires_on is not null;
create index papers_holder_category
  on papers (holder_id, category_key) where archived_at is null;
create index papers_category_expiry
  on papers (category_key, expires_on) where archived_at is null;
create index papers_in_progress
  on papers (state) where state = 'in_progress';

create table paper_numbers (
  document_id uuid primary key references papers(id) on delete cascade,
  number text not null check (length(btrim(number)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table paper_categories enable row level security;
alter table paper_holders enable row level security;
alter table papers enable row level security;
alter table paper_numbers enable row level security;

create view my_paper_holders as
  select h.id
    from paper_holders h
   where h.user_id = public.core_current_user_id();

create view my_papers as
  select d.id, d.holder_id, d.visibility
    from papers d
   where d.visibility = 'household'
      or d.holder_id in (select id from my_paper_holders);

create policy paper_categories_read on paper_categories
  for select to authenticated
  using (true);

create policy paper_holders_read on paper_holders
  for select to authenticated
  using (true);

create policy papers_read on papers
  for select to authenticated
  using (visibility = 'household' or holder_id in (select id from my_paper_holders));
