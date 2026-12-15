-- Finanzas 1.6.0 (task 15): demo hooks used by the Core demo dataset.
-- `seed_demo(ids)` creates one shared Spanish household account with its
-- bank accounts, envelopes, a learned rule, one confirmed import and realistic
-- movements. `clear_demo()` removes only the account this hook creates.
-- The hook is idempotent: a second run returns zero counts.

create function seed_demo(ids jsonb) returns jsonb
language plpgsql
as $$
declare
  ana uuid := (ids -> 'users' -> 0 ->> 'id')::uuid;
  luis uuid := (ids -> 'users' -> 1 ->> 'id')::uuid;
  marta uuid := (ids -> 'users' -> 2 ->> 'id')::uuid;
  account uuid;
  ana_member uuid;
  luis_member uuid;
  marta_member uuid;
  checking uuid;
  card uuid;
  env_car uuid;
  env_home uuid;
  env_holidays uuid;
  env_school uuid;
  rule_id uuid;
  import_id uuid;
  month_start date := date_trunc('month', current_date)::date;
  month_end date := (date_trunc('month', current_date) + interval '1 month - 1 day')::date;
begin
  if ana is null then
    return jsonb_build_object('accounts', 0);
  end if;
  select id into account
    from module_finanzas.accounts
   where name = 'Familia Demo' and created_by = ana
   limit 1;
  if account is not null then
    return jsonb_build_object('accounts', 0);
  end if;

  insert into module_finanzas.accounts (name, base_currency, created_by)
  values ('Familia Demo', 'EUR', ana)
  returning id into account;

  insert into module_finanzas.members (account_id, user_id, role, state, joined_at)
  values (account, ana, 'owner', 'active', now())
  returning id into ana_member;
  if luis is not null then
    insert into module_finanzas.members (account_id, user_id, role, state, joined_at)
    values (account, luis, 'member', 'active', now())
    returning id into luis_member;
  end if;
  if marta is not null then
    insert into module_finanzas.members (account_id, user_id, role, state, joined_at)
    values (account, marta, 'viewer', 'active', now())
    returning id into marta_member;
  end if;

  insert into module_finanzas.member_events (account_id, member_id, action, actor_id, detail)
  values (account, ana_member, 'added', ana, jsonb_build_object('role_after', 'owner'));
  if luis_member is not null then
    insert into module_finanzas.member_events (account_id, member_id, action, actor_id, detail)
    values (account, luis_member, 'added', ana, jsonb_build_object('role_after', 'member'));
  end if;
  if marta_member is not null then
    insert into module_finanzas.member_events (account_id, member_id, action, actor_id, detail)
    values (account, marta_member, 'added', ana, jsonb_build_object('role_after', 'viewer'));
  end if;

  insert into module_finanzas.bank_accounts
    (account_id, name, institution, kind, currency, iban_last4, opening_balance_minor)
  values (account, 'Cuenta nómina', 'CaixaBank', 'checking', 'EUR', '4821', 250000)
  returning id into checking;
  insert into module_finanzas.bank_accounts
    (account_id, name, institution, kind, currency)
  values (account, 'Tarjeta', 'CaixaBank', 'card', 'EUR')
  returning id into card;

  insert into module_finanzas.envelopes (account_id, name, color_slot, created_by)
  values (account, 'Coche', 'amber', ana)
  returning id into env_car;
  insert into module_finanzas.envelopes (account_id, name, color_slot, created_by)
  values (account, 'Casa', 'sky', ana)
  returning id into env_home;
  insert into module_finanzas.envelopes (account_id, name, color_slot, created_by)
  values (account, 'Vacaciones', 'violet', ana)
  returning id into env_holidays;
  insert into module_finanzas.envelopes (account_id, name, color_slot, created_by)
  values (account, 'Colegio', 'emerald', ana)
  returning id into env_school;

  insert into module_finanzas.rules
    (account_id, origin, pattern, match, category_key, nature, recurring, cost_type,
     beneficiary, reimbursable, active, normalization_version, hits, last_hit_at,
     learned_from, created_by)
  values
    (account, 'confirmation', 'mercadona', 'exact', 'food.groceries', 'one_off',
     'no', 'variable', 'household', 'no', true, 1, 2, now(),
     jsonb_build_object('concept', 'COMPRA TARJETA MERCADONA', 'changed_destination', false),
     ana)
  returning id into rule_id;

  insert into module_finanzas.imports
    (account_id, bank_account_id, period_start, period_end, currency,
     movements_created, movements_skipped, checksum_ok, created_by)
  values (account, checking, month_start, month_end, 'EUR', 10, 0, true, ana)
  returning id into import_id;

  insert into module_finanzas.movements
    (import_id, account_id, bank_account_id, occurred_on, amount_minor, currency,
     concept, normalized_concept, dedupe_concept, normalization_version,
     category_key, nature, recurring, cost_type, beneficiary, reimbursable,
     envelope_id, matched_rule_id, dedupe_key, occurrence, created_by)
  values
    (import_id, account, checking, month_start + 1, -95000, 'EUR',
     'ALQUILER VIVIENDA', 'alquiler vivienda', 'ALQUILER VIVIENDA', 1,
     'home.rent', 'one_off', 'yes', 'fixed', 'household', 'no',
     env_home, null, repeat(md5('demo alquiler'), 2), 1, ana),
    (import_id, account, checking, month_start + 2, -4250, 'EUR',
     'COMPRA TARJETA MERCADONA', 'mercadona', 'COMPRA TARJETA MERCADONA', 1,
     'food.groceries', 'one_off', 'no', 'variable', 'household', 'no',
     null, rule_id, repeat(md5('demo mercadona'), 2), 1, ana),
    (import_id, account, checking, month_start + 3, -7850, 'EUR',
     'RECIBO IBERDROLA', 'recibo iberdrola', 'RECIBO IBERDROLA', 1,
     'utilities.electricity', 'subscription', 'yes', 'fixed', 'household', 'no',
     env_home, null, repeat(md5('demo iberdrola'), 2), 1, ana),
    (import_id, account, checking, month_start + 4, -6000, 'EUR',
     'GASOLINA REPSOL', 'gasolina repsol', 'GASOLINA REPSOL', 1,
     'vehicle.fuel', 'one_off', 'no', 'variable', 'household', 'no',
     env_car, null, repeat(md5('demo gasolina'), 2), 1, ana),
    (import_id, account, checking, month_start + 5, -1299, 'EUR',
     'NETFLIX SUSCRIPCION', 'netflix suscripcion', 'NETFLIX SUSCRIPCION', 1,
     'leisure.subscriptions', 'subscription', 'yes', 'fixed', 'household', 'no',
     null, null, repeat(md5('demo netflix'), 2), 1, ana),
    (import_id, account, checking, month_start + 6, -1850, 'EUR',
     'FARMACIA CENTRAL', 'farmacia central', 'FARMACIA CENTRAL', 1,
     'health.pharmacy', 'one_off', 'no', 'variable', 'partner', 'no',
     null, null, repeat(md5('demo farmacia'), 2), 1, ana),
    (import_id, account, checking, month_start + 7, 210000, 'EUR',
     'NOMINA NOVIEMBRE', 'nomina noviembre', 'NOMINA NOVIEMBRE', 1,
     'income.salary', 'one_off', 'yes', 'fixed', 'me', 'no',
     null, null, repeat(md5('demo nomina'), 2), 1, ana),
    (import_id, account, checking, month_start + 8, -30000, 'EUR',
     'TRANSFERENCIA A AHORRO', 'transferencia a ahorro', 'TRANSFERENCIA A AHORRO', 1,
     'banca.savings', 'transfer', 'yes', 'fixed', 'household', 'no',
     null, null, repeat(md5('demo ahorro'), 2), 1, ana),
    (import_id, account, checking, month_start + 9, -12000, 'EUR',
     'VIAJE TRABAJO MADRID', 'viaje trabajo madrid', 'VIAJE TRABAJO MADRID', 1,
     'trabajo.travel', 'one_off', 'no', 'variable', 'me', 'yes',
     null, null, repeat(md5('demo viaje'), 2), 1, ana),
    (import_id, account, checking, month_start + 10, -20000, 'EUR',
     'TRANSFERENCIA ENTRE CUENTAS', 'transferencia entre cuentas',
     'TRANSFERENCIA ENTRE CUENTAS', 1,
     'internal.transfer', 'transfer', 'no', 'fixed', 'household', 'no',
     null, null, repeat(md5('demo traspaso'), 2), 1, ana);

  return jsonb_build_object(
    'accounts', 1,
    'members', (select count(*)::int from module_finanzas.members where account_id = account),
    'bank_accounts', (select count(*)::int from module_finanzas.bank_accounts where account_id = account),
    'envelopes', (select count(*)::int from module_finanzas.envelopes where account_id = account),
    'rules', (select count(*)::int from module_finanzas.rules where account_id = account),
    'imports', (select count(*)::int from module_finanzas.imports where account_id = account),
    'movements', (select count(*)::int from module_finanzas.movements where account_id = account)
  );
end;
$$;

create function clear_demo() returns jsonb
language plpgsql
as $$
declare
  removed int;
begin
  delete from module_finanzas.accounts where name = 'Familia Demo';
  get diagnostics removed = row_count;
  return jsonb_build_object('accounts', removed);
end;
$$;
