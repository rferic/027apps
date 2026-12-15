-- Finanzas 1.4.0 (spec §10.1): panel dashboard widget `finanzas.metric`.
-- `widget_imports(uid)` answers, for the active shared accounts the caller
-- belongs to, how many imports were confirmed this month and the month's
-- consumption spend (excluding internal transfers, work and banca). The
-- dashboard renders a scalar value, a label key and a detail key with params;
-- module locales translate both keys.

create function widget_imports(uid uuid) returns jsonb
language sql
stable
as $$
  with member_accounts as (
    select m.account_id
      from module_finanzas.members m
     where m.user_id = uid
       and m.state = 'active'
  ),
  month_imports as (
    select count(*)::int as total
      from module_finanzas.imports i
     where i.account_id in (select account_id from member_accounts)
       and i.created_at >= date_trunc('month', now())
  ),
  month_spend as (
    select mv.currency,
           coalesce(sum(-mv.amount_minor) filter (where mv.amount_minor < 0), 0)::bigint as amount_minor
      from module_finanzas.movements mv
     where mv.account_id in (select account_id from member_accounts)
       and mv.occurred_on >= date_trunc('month', current_date)::date
       and mv.category_key not like 'internal.%'
       and mv.category_key not like 'trabajo.%'
       and mv.category_key not like 'banca.%'
     group by mv.currency
     order by amount_minor desc, mv.currency asc
     limit 1
  )
  select jsonb_build_object(
    'value', (select total from month_imports),
    'label', 'imports this month',
    'detail', 'Monthly spend: {amount} {currency}',
    'params', jsonb_build_object(
      'amount', coalesce((select to_char(amount_minor / 100.0, 'FM999999990.00') from month_spend), '0.00'),
      'currency', coalesce((select currency from month_spend), '')
    )
  );
$$;
