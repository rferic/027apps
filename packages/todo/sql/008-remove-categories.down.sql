-- Reverse 008-remove-categories.sql. The schema comes back empty: the catalog
-- rows and the assignments are gone on purpose (the spec calls the removal
-- irreversible). `seed_demo` keeps ignoring categories, so a downgrade does not
-- resurrect the demo category either.

create table todo_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 40),
  emoji      text not null default '📌' check (char_length(emoji) between 1 and 8),
  color      text not null default 'slate'
             check (color in ('teal','indigo','violet','amber','rose','emerald','sky','slate')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (name)
);

alter table todo_categories enable row level security;

create policy todo_categories_read on todo_categories
  for select to authenticated
  using (true);

alter table todo_tasks
  add column category_id uuid references todo_categories(id) on delete set null;
