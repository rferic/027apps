-- Finances 1.12.0: keep the app home widget scoped to one group (the first
-- active group by name, matching the PWA home budget helper): month spending,
-- imports, recent imports and budget bars all come from the same group instead
-- of mixing every group's spending with one group's budgets.

create or replace function widget_summary(uid uuid) returns jsonb
language sql
stable
as $$
  with mine as (
    select a.id, a.name, a.base_currency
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
     order by name asc, id asc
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
      join main on main.id = mv.account_id
     where date_trunc('month', mv.occurred_on) = date_trunc('month', current_date)
       and split_part(mv.category_key, '.', 1) not in ('internal', 'trabajo', 'banca', 'income')
  ),
  month_imports as (
    select count(*)::int as total
      from imports i
      join main on main.id = i.account_id
     where date_trunc('month', i.created_at) = date_trunc('month', now())
  ),
  recent as (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) as rows
      from (
        select i.id, i.account_id, i.period_start, i.period_end,
               i.movements_created, i.movements_skipped,
               i.checksum_ok, i.checksum_ack_reason, i.created_at
          from imports i
          join main on main.id = i.account_id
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
