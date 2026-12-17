-- Finances 1.9.0 (monthly budgets by category group): one optional monthly
-- budget per shared account and personal-spending category group. The amount
-- lives in the account base currency minor units and must be positive; no row
-- means no budget for that group. Only personal-spending groups are allowed:
-- banca (savings/investment), internal (transfers), income and trabajo (work)
-- never take part in personal consumption and cannot be budgeted.
--
-- RLS filters SELECT by shared-account membership through the existing
-- finances_my_membership view; writes come only through the service-role use
-- cases, like the rest of the module.
--
-- The app home widget resolver (`widget_summary`) is extended with a compact
-- `budgets` array of the current month for the main group (warning/exceeded
-- first), so Android's Finances home card and the PWA widget can paint budget
-- progress without a second request.

create table category_budgets (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  group_key text not null references category_groups(key) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, group_key),
  constraint category_budgets_personal_group_check
    check (group_key in (
      'home', 'utilities', 'food', 'vehicle', 'health',
      'family', 'leisure', 'shopping', 'finance', 'otros'
    ))
);

create index category_budgets_account on category_budgets (account_id);

alter table category_budgets enable row level security;

create policy category_budgets_read on category_budgets
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

create or replace function widget_summary(uid uuid) returns jsonb
language sql
stable
as $$
  with mine as (
    select a.id, a.base_currency
      from accounts a
      join members m
        on m.account_id = a.id
       and m.user_id = uid
       and m.state = 'active'
     where a.archived_at is null
  ),
  main as (
    select id, base_currency
      from mine
     order by id asc
     limit 1
  ),
  month_spend as (
    select coalesce(sum(
             case
               when mv.amount_minor < 0 then -mv.amount_minor
               when mv.nature = 'refund' then -mv.amount_minor
               else 0
             end
           ), 0)::bigint as total_minor
      from movements mv
      join mine on mine.id = mv.account_id
      join main on main.base_currency = mine.base_currency
     where date_trunc('month', mv.occurred_on) = date_trunc('month', current_date)
       and split_part(mv.category_key, '.', 1) not in ('internal', 'trabajo', 'banca', 'income')
  ),
  month_imports as (
    select count(*)::int as total
      from imports i
      join mine on mine.id = i.account_id
     where date_trunc('month', i.created_at) = date_trunc('month', now())
  ),
  recent as (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) as rows
      from (
        select i.id, i.account_id, i.period_start, i.period_end,
               i.movements_created, i.movements_skipped,
               i.checksum_ok, i.checksum_ack_reason, i.created_at
          from imports i
          join mine on mine.id = i.account_id
         order by i.created_at desc
         limit 3
      ) r
  ),
  budget_rows as (
    select b.group_key,
           b.amount_minor,
           coalesce((
             select sum(
                      case
                        when mv.amount_minor < 0 then -mv.amount_minor
                        when mv.amount_minor > 0 and mv.nature = 'refund' then -mv.amount_minor
                        else 0
                      end
                    )
               from movements mv
               join categories c on c.key = mv.category_key
              where mv.account_id = b.account_id
                and c.group_key = b.group_key
                and date_trunc('month', mv.occurred_on) = date_trunc('month', current_date)
           ), 0)::bigint as spent_minor
      from category_budgets b
      join main on main.id = b.account_id
  ),
  budgets_json as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'group_key', group_key,
      'amount_minor', amount_minor,
      'spent_minor', spent_minor,
      'percent', case
                   when amount_minor > 0
                     then round(spent_minor * 100.0 / amount_minor)::int
                   else 0
                 end,
      'status', case
                  when spent_minor >= amount_minor then 'exceeded'
                  when spent_minor * 5 >= amount_minor * 4 then 'warning'
                  else 'ok'
                end
    ) order by
      case
        when spent_minor >= amount_minor then 0
        when spent_minor * 5 >= amount_minor * 4 then 1
        else 2
      end,
      spent_minor * 100.0 / amount_minor desc,
      group_key asc), '[]'::jsonb) as rows
      from budget_rows
  )
  select jsonb_build_object(
    'value', (select total_minor from month_spend),
    'label', (select base_currency from main),
    'detail', (select total from month_imports),
    'currency', (select base_currency from main),
    'month_total_minor', (select total_minor from month_spend),
    'imports_this_month', (select total from month_imports),
    'recent_imports', (select rows from recent),
    'budgets', (select rows from budgets_json)
  );
$$;
