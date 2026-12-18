-- Finances 1.0.0 (spec 2026-12-14 §4.2, §4.5, §5): shared accounts, their
-- members and membership audit, bank accounts, report envelopes and the closed
-- two-level category catalogue (14 groups, 60 leaves).
--
-- Every table lives in `module_finances` without a module prefix. Client writes
-- never come through PostgREST: the API uses service_role after checking module,
-- permission, scope and membership. RLS below is the second lock and filters SELECT
-- by membership through the view `finances_my_membership` (a policy cannot read
-- the table it protects without recursing). The catalogue is global and read-only
-- for any authenticated caller; only the installer seeds it.

-- Five closed attribute domains (spec §5.2). Later migrations (rules 1.1.0 and
-- movements 1.2.0) use these domains on their attribute columns; the checks live
-- here so every table shares one closed vocabulary and no free-text value fits.
create domain nature_domain as text
  check (value in ('one_off', 'subscription', 'refund', 'fee', 'transfer'));
create domain recurring_domain as text
  check (value in ('yes', 'no'));
create domain cost_type_domain as text
  check (value in ('fixed', 'variable'));
create domain beneficiary_domain as text
  check (value in ('me', 'partner', 'children', 'household', 'others'));
create domain reimbursable_domain as text
  check (value in ('yes', 'no', 'pending'));

create table accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  base_currency char(3) not null check (base_currency ~ '^[A-Z]{3}$'),
  created_by uuid references public.profiles(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  role text not null check (role in ('owner', 'member', 'viewer')),
  state text not null default 'active' check (state in ('active', 'left', 'removed')),
  joined_at timestamptz,
  left_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, user_id)
);

create table member_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  member_id uuid references members(id) on delete set null,
  action text not null check (action in ('added', 'role_changed', 'removed', 'left', 'owner_assigned')),
  actor_id uuid references public.profiles(id) on delete set null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  institution text check (institution is null or length(btrim(institution)) between 1 and 80),
  kind text not null check (kind in ('checking', 'savings', 'card', 'cash')),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  iban_last4 char(4) check (iban_last4 is null or iban_last4 ~ '^[A-Za-z0-9]{4}$'),
  opening_balance_minor bigint,
  import_profile jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, name)
);

create table envelopes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  color_slot text not null default 'teal'
    check (color_slot in ('teal', 'indigo', 'violet', 'amber', 'rose', 'emerald', 'sky', 'slate')),
  archived_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, name)
);

create table category_groups (
  key text primary key check (key ~ '^[a-z_]+$'),
  label text not null,
  sort_order int not null unique,
  color_slot text not null default 'slate'
    check (color_slot in ('teal', 'cyan', 'amber', 'orange', 'rose', 'emerald', 'violet', 'fuchsia', 'blue', 'sky', 'slate', 'red', 'indigo', 'lime')),
  icon text not null check (icon ~ '^[a-z][a-z0-9-]*$')
);

create table categories (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  group_key text not null references category_groups(key) on delete restrict,
  label text not null,
  direction text not null check (direction in ('expense', 'income', 'internal')),
  sort_order int not null,
  icon text not null check (icon ~ '^[a-z][a-z0-9-]*$')
);

create index categories_group_order on categories (group_key, sort_order);
create index member_events_account_created on member_events (account_id, created_at desc);
create index members_active_user on members (user_id) where state = 'active';

-- BEGIN GENERATED CATALOGUE SEED
-- Generated from docs/tasks/sprint-26-finanzas/spec.md §5.1 by
-- packages/finances/scripts/generate-catalogue.mjs; edit the spec, regenerate.
insert into category_groups (key, label, sort_order, color_slot, icon) values
  ('home', 'Home', 1, 'teal', 'house'),
  ('utilities', 'Utilities', 2, 'cyan', 'plug'),
  ('food', 'Food', 3, 'amber', 'utensils'),
  ('vehicle', 'Vehicle', 4, 'orange', 'car'),
  ('health', 'Health', 5, 'rose', 'medical-cross'),
  ('family', 'Family and education', 6, 'emerald', 'users'),
  ('leisure', 'Leisure', 7, 'violet', 'sparkles'),
  ('shopping', 'Shopping', 8, 'fuchsia', 'shopping-bag'),
  ('finance', 'Finance', 9, 'blue', 'landmark'),
  ('banca', 'Savings and investment', 10, 'sky', 'piggy-bank'),
  ('internal', 'Internal', 11, 'slate', 'repeat'),
  ('income', 'Income', 12, 'lime', 'trending-up'),
  ('otros', 'Other', 13, 'red', 'shapes'),
  ('trabajo', 'Work', 14, 'indigo', 'briefcase');

insert into categories (key, group_key, label, direction, sort_order, icon) values
  ('home.rent', 'home', 'Rent', 'expense', 1, 'key'),
  ('home.mortgage', 'home', 'Mortgage', 'expense', 2, 'house-percent'),
  ('home.community', 'home', 'Community fees', 'expense', 3, 'buildings'),
  ('home.insurance', 'home', 'Home insurance', 'expense', 4, 'shield-house'),
  ('home.repairs', 'home', 'Repairs and maintenance', 'expense', 5, 'hammer'),
  ('home.goods', 'home', 'Furniture and household goods', 'expense', 6, 'sofa'),
  ('utilities.electricity', 'utilities', 'Electricity', 'expense', 7, 'bolt'),
  ('utilities.gas', 'utilities', 'Gas', 'expense', 8, 'flame'),
  ('utilities.water', 'utilities', 'Water', 'expense', 9, 'droplet'),
  ('utilities.internet', 'utilities', 'Internet', 'expense', 10, 'wifi'),
  ('utilities.mobile', 'utilities', 'Mobile', 'expense', 11, 'smartphone'),
  ('food.groceries', 'food', 'Groceries', 'expense', 12, 'shopping-cart'),
  ('food.restaurants', 'food', 'Restaurants and bars', 'expense', 13, 'plate'),
  ('food.cafes', 'food', 'Cafés', 'expense', 14, 'coffee'),
  ('vehicle.fuel', 'vehicle', 'Fuel', 'expense', 15, 'fuel-pump'),
  ('vehicle.maintenance', 'vehicle', 'Maintenance and repairs', 'expense', 16, 'wrench'),
  ('vehicle.insurance', 'vehicle', 'Vehicle insurance', 'expense', 17, 'shield-check'),
  ('vehicle.taxes', 'vehicle', 'Vehicle tax and inspection', 'expense', 18, 'file-check'),
  ('vehicle.parking', 'vehicle', 'Parking and tolls', 'expense', 19, 'parking'),
  ('vehicle.public', 'vehicle', 'Public transport', 'expense', 20, 'bus'),
  ('health.pharmacy', 'health', 'Pharmacy', 'expense', 21, 'pill'),
  ('health.doctor', 'health', 'Doctor and specialists', 'expense', 22, 'stethoscope'),
  ('health.dental', 'health', 'Dental', 'expense', 23, 'tooth'),
  ('health.insurance', 'health', 'Health insurance', 'expense', 24, 'shield-plus'),
  ('health.physiotherapy', 'health', 'Physiotherapy', 'expense', 25, 'activity'),
  ('family.education', 'family', 'Education', 'expense', 26, 'graduation-cap'),
  ('family.childcare', 'family', 'Childcare', 'expense', 27, 'baby'),
  ('family.extracurriculars', 'family', 'Extracurriculars', 'expense', 28, 'palette'),
  ('family.pets', 'family', 'Pets', 'expense', 29, 'paw'),
  ('family.care', 'family', 'Care', 'expense', 30, 'hand-heart'),
  ('leisure.subscriptions', 'leisure', 'Streaming and subscriptions', 'expense', 31, 'tv'),
  ('leisure.travel', 'leisure', 'Travel and holidays', 'expense', 32, 'plane'),
  ('leisure.events', 'leisure', 'Cinema and events', 'expense', 33, 'film'),
  ('leisure.sport', 'leisure', 'Sport and gym', 'expense', 34, 'dumbbell'),
  ('shopping.clothing', 'shopping', 'Clothing and footwear', 'expense', 35, 'shirt'),
  ('shopping.electronics', 'shopping', 'Electronics', 'expense', 36, 'laptop'),
  ('shopping.personal_care', 'shopping', 'Personal care', 'expense', 37, 'spray'),
  ('finance.fees', 'finance', 'Bank fees and commissions', 'expense', 38, 'percent'),
  ('finance.interest', 'finance', 'Interest', 'expense', 39, 'coins'),
  ('finance.taxes', 'finance', 'Taxes', 'expense', 40, 'receipt'),
  ('banca.savings', 'banca', 'Savings', 'expense', 41, 'wallet'),
  ('banca.pots', 'banca', 'Savings pots', 'expense', 42, 'jar'),
  ('banca.investment', 'banca', 'Investments', 'expense', 43, 'chart-line'),
  ('banca.pensions', 'banca', 'Pensions', 'expense', 44, 'umbrella'),
  ('internal.transfer', 'internal', 'Transfer between accounts', 'internal', 45, 'arrows-left-right'),
  ('internal.cash', 'internal', 'Cash withdrawal', 'internal', 46, 'banknote'),
  ('internal.adjustment', 'internal', 'Balance adjustment', 'internal', 47, 'scale'),
  ('income.salary', 'income', 'Salary', 'income', 48, 'money-bag'),
  ('income.pension', 'income', 'Pension', 'income', 49, 'armchair'),
  ('income.benefits', 'income', 'Benefits', 'income', 50, 'life-buoy'),
  ('income.refund', 'income', 'Refunds and reimbursements', 'income', 51, 'rotate-ccw'),
  ('otros.donaciones', 'otros', 'Donations', 'expense', 52, 'heart'),
  ('otros.varios', 'otros', 'Various', 'expense', 53, 'more-horizontal'),
  ('trabajo.travel', 'trabajo', 'Travel', 'expense', 54, 'route'),
  ('trabajo.trips', 'trabajo', 'Business trips', 'expense', 55, 'suitcase'),
  ('trabajo.meals', 'trabajo', 'Meals', 'expense', 56, 'bowl'),
  ('trabajo.equipment', 'trabajo', 'Equipment', 'expense', 57, 'toolbox'),
  ('trabajo.training', 'trabajo', 'Training', 'expense', 58, 'book-open'),
  ('trabajo.software', 'trabajo', 'Software', 'expense', 59, 'code'),
  ('trabajo.other', 'trabajo', 'Other work', 'expense', 60, 'clipboard');
-- END GENERATED CATALOGUE SEED

alter table accounts enable row level security;
alter table members enable row level security;
alter table member_events enable row level security;
alter table bank_accounts enable row level security;
alter table envelopes enable row level security;
alter table category_groups enable row level security;
alter table categories enable row level security;

create view finances_my_membership as
  select m.account_id, m.role
    from module_finances.members m
   where m.user_id = public.core_current_user_id()
     and m.state = 'active';

create policy accounts_read on accounts
  for select to authenticated
  using (id in (select account_id from finances_my_membership));

create policy members_read on members
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create policy member_events_read on member_events
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create policy bank_accounts_read on bank_accounts
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create policy envelopes_read on envelopes
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create policy category_groups_read on category_groups
  for select to authenticated
  using (true);

create policy categories_read on categories
  for select to authenticated
  using (true);
