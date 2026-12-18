-- Reverse 010-budgets.sql (Finances 1.9.0): restore the original
-- widget_summary resolver (1.5.0) and drop the monthly budgets table and its
-- read policy. No other Finances table is touched; group books, members,
-- movements and imports stay intact.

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
    select base_currency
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
  )
  select jsonb_build_object(
    'value', (select total_minor from month_spend),
    'label', (select base_currency from main),
    'detail', (select total from month_imports),
    'currency', (select base_currency from main),
    'month_total_minor', (select total_minor from month_spend),
    'imports_this_month', (select total from month_imports),
    'recent_imports', (select rows from recent)
  );
$$;

drop policy if exists category_budgets_read on category_budgets;
drop table if exists category_budgets;
