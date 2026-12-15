-- Documents 1.0.0 (spec 2026-12-14 §4): holders, the closed category
-- catalogue (5 groups and 17 categories), documents, renewal state and
-- visibility, the separate document number table and RLS.
--
-- Tables live in `module_documents` without a module prefix. Client writes
-- never come through PostgREST: the API uses service_role after checking
-- module, permission, scope and visibility. RLS is the second lock and filters
-- SELECT through the views `my_holders` and `my_documents` (a policy cannot
-- read the table it protects without recursing). The category catalogue is
-- global and read-only for any authenticated caller; only this seed populates
-- it. `document_numbers` has no policy for authenticated callers: only the
-- service-role reveal route reads it.

create table document_categories (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  group_key text not null
    check (group_key ~ '^[a-z_]+$' and group_key = split_part(key, '.', 1)),
  label text not null check (length(btrim(label)) >= 1),
  sort_order int not null check (sort_order > 0),
  is_fallback bool not null default false,
  check (not is_fallback or key = 'other.other')
);

create unique index document_categories_one_fallback
  on document_categories (is_fallback) where is_fallback;
create index document_categories_group_order
  on document_categories (group_key, sort_order);

-- BEGIN GENERATED CATALOGUE SEED
-- Generated from docs/tasks/sprint-28-documentos/spec.md §4.8 by
-- packages/documents/scripts/generate-catalogue.mjs; edit the spec, regenerate.
insert into document_categories (key, group_key, label, sort_order, is_fallback) values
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

create table holders (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  user_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index holders_active_name
  on holders (lower(btrim(display_name))) where archived_at is null;

create table documents (
  id uuid primary key default gen_random_uuid(),
  holder_id uuid not null references holders(id) on delete restrict,
  category_key text not null references document_categories(key) on delete restrict,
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

create index documents_expiry_active
  on documents (expires_on) where archived_at is null and expires_on is not null;
create index documents_holder_category
  on documents (holder_id, category_key) where archived_at is null;
create index documents_category_expiry
  on documents (category_key, expires_on) where archived_at is null;
create index documents_in_progress
  on documents (state) where state = 'in_progress';

create table document_numbers (
  document_id uuid primary key references documents(id) on delete cascade,
  number text not null check (length(btrim(number)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table document_categories enable row level security;
alter table holders enable row level security;
alter table documents enable row level security;
alter table document_numbers enable row level security;

create view my_holders as
  select h.id
    from holders h
   where h.user_id = public.core_current_user_id();

create view my_documents as
  select d.id, d.holder_id, d.visibility
    from documents d
   where d.visibility = 'household'
      or d.holder_id in (select id from my_holders);

create policy document_categories_read on document_categories
  for select to authenticated
  using (true);

create policy holders_read on holders
  for select to authenticated
  using (true);

create policy documents_read on documents
  for select to authenticated
  using (visibility = 'household' or holder_id in (select id from my_holders));
