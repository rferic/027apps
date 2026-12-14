-- Finanzas 1.3.0 (spec 2026-12-14 §4.2, §5.4, §7.6): concept dictionary with
-- the category_variable flag. A row matches a normalised concept key (exact)
-- or a prefix; variable rows never teach an automatic concept rule and cap
-- their review confidence at medium. The flag can be toggled from the review
-- or the panel, recording reason, actor and timestamp. RLS is read-only for
-- authenticated callers; only the service-role use cases write.

create table concept_patterns (
  id uuid primary key default gen_random_uuid(),
  pattern text not null check (pattern ~ '^[a-z0-9_ ]+$' and length(pattern) between 1 and 160),
  match text not null default 'exact' check (match in ('exact', 'prefix')),
  category_variable boolean not null default true,
  reason text not null check (length(btrim(reason)) between 1 and 200),
  source text not null default 'seed' check (source in ('seed', 'review', 'panel')),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pattern, match)
);

create index concept_patterns_variable_order on concept_patterns (category_variable, pattern);

insert into concept_patterns (pattern, match, category_variable, reason, source) values
  ('bizum', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('bizums', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('transferencia', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('transferencias', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('transfer', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('transfers', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('transf', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('trf', 'prefix', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('pago', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('pagos', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('compra', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('compras', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('recibo', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('recibos', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('domiciliacion', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('domiciliaciones', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('domiciliado', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('domiciliada', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('domiciliados', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('domiciliadas', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('adeudo', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('adeudos', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('adeudo domiciliacion', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('cargo', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('cargos', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('liquidacion', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed'),
  ('liquidaciones', 'exact', true, 'Generic bank pattern: the category is variable by default.', 'seed');

alter table concept_patterns enable row level security;

create policy concept_patterns_read on concept_patterns
  for select to authenticated
  using (true);
