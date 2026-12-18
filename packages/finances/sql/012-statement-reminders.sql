-- Finances 1.11.0 (missing statement reminders): each active bank account can
-- ask for a push reminder when no confirmed import covers the previous
-- calendar month. The group's active owner(s) receive it once the instance
-- local date reaches N days after the last day of the previous month (N comes
-- from finances.statement_reminder_days, default 14, bounded 1..31).
--
-- statement_reminder_log is the idempotency stamp: one row per bank account
-- and previous month, claimed inside the job's transaction, so repeated runs
-- and restarts never notify twice for the same month.
--
-- A month counts as covered only when one import of that bank account has
-- period_start <= month_start and period_end >= month_end: a period that spans
-- months covers the month only if it contains it entirely. The job reads the
-- settings the Core dispatcher exposes in app.module_settings and the instance
-- timezone in app.instance_timezone, with UTC as the fallback.

alter table bank_accounts
  add column statement_reminder_enabled boolean not null default true;

create table statement_reminder_log (
  account_id uuid not null references accounts(id) on delete cascade,
  bank_account_id uuid not null references bank_accounts(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  sent_at timestamptz not null default now(),
  primary key (bank_account_id, month)
);

create index statement_reminder_log_account on statement_reminder_log (account_id);

alter table statement_reminder_log enable row level security;

create policy statement_reminder_log_read on statement_reminder_log
  for select to authenticated
  using (account_id in (select account_id from finances_my_membership));

-- Testable core: evaluates one instant in one IANA time zone with an explicit
-- N. Claims one log row per affected bank account before emitting one notice
-- per active owner; both happen inside the caller's transaction.
create function statement_reminders_at(p_now timestamptz, p_days int, p_timezone text)
returns jsonb
language plpgsql
as $$
declare
  local_today date;
  previous_month date;
  previous_month_end date;
  due_on date;
  r record;
  owner_row record;
  inserted int;
  n_sent int := 0;
  notices jsonb := '[]'::jsonb;
  month_key text;
begin
  if p_days is null or p_days < 1 or p_days > 31 then
    p_days := 14;
  end if;
  local_today := (p_now at time zone coalesce(nullif(p_timezone, ''), 'UTC'))::date;
  previous_month := (date_trunc('month', local_today) - interval '1 month')::date;
  previous_month_end := (date_trunc('month', local_today) - interval '1 day')::date;
  month_key := to_char(previous_month, 'YYYY-MM');
  due_on := previous_month_end + p_days;
  if local_today < due_on then
    return jsonb_build_object('month', month_key, 'sent', 0, 'notices', '[]'::jsonb);
  end if;

  for r in
    select b.id as bank_account_id,
           b.account_id,
           b.name as bank_account_name,
           a.name as group_name
      from bank_accounts b
      join accounts a on a.id = b.account_id
     where b.archived_at is null
       and a.archived_at is null
       and b.statement_reminder_enabled
       and exists (
         select 1 from imports i where i.bank_account_id = b.id
       )
       and exists (
         select 1 from members o
          where o.account_id = a.id
            and o.role = 'owner'
            and o.state = 'active'
            and o.user_id is not null
       )
       and not exists (
         select 1 from imports i
          where i.bank_account_id = b.id
            and i.period_start <= previous_month
            and i.period_end >= previous_month_end
       )
       and not exists (
         select 1 from statement_reminder_log l
          where l.bank_account_id = b.id and l.month = previous_month
       )
     order by b.account_id asc, b.id asc
     for update of b
  loop
    insert into statement_reminder_log (account_id, bank_account_id, month)
    select r.account_id, r.bank_account_id, previous_month
     where not exists (
       select 1 from statement_reminder_log l
        where l.bank_account_id = r.bank_account_id and l.month = previous_month
     );
    get diagnostics inserted = row_count;
    if inserted > 0 then
      for owner_row in
        select o.user_id
          from members o
         where o.account_id = r.account_id
           and o.role = 'owner'
           and o.state = 'active'
           and o.user_id is not null
         order by o.user_id asc
      loop
        notices := notices || jsonb_build_object(
          'type', 'finances.statement_missing',
          'target', 'user',
          'subject_id', owner_row.user_id,
          'resource', jsonb_build_object(
            'bank_account_id', r.bank_account_id,
            'bank_account_name', r.bank_account_name,
            'description', r.bank_account_name,
            'group_id', r.account_id,
            'group_name', r.group_name,
            'month', month_key,
            'actor_id', null,
            'actor_name', ''
          ),
          'notify', jsonb_build_array('push')
        );
      end loop;
      n_sent := n_sent + 1;
    end if;
  end loop;

  return jsonb_build_object('month', month_key, 'sent', n_sent, 'notices', notices);
end
$$;

-- Dispatcher entry point: reads the settings the Core exposes in the session
-- variables, falls back safely on missing or malformed values and runs the
-- pass with the database clock.
create function job_statement_reminders() returns jsonb
language plpgsql
as $$
declare
  settings jsonb := '{}'::jsonb;
  raw_settings text;
  timezone_name text;
  days_text text;
  enabled_text text;
  days int := 14;
begin
  raw_settings := current_setting('app.module_settings', true);
  if raw_settings is not null and raw_settings <> '' then
    begin
      settings := raw_settings::jsonb;
    exception when others then
      settings := '{}'::jsonb;
    end;
  end if;
  days_text := settings ->> 'finances.statement_reminder_days';
  if days_text ~ '^[0-9]{1,2}$' then
    days := days_text::int;
  end if;
  if days < 1 or days > 31 then
    days := 14;
  end if;
  enabled_text := settings ->> 'finances.statement_reminder_enabled';
  if enabled_text = 'false' then
    return jsonb_build_object('sent', 0, 'notices', '[]'::jsonb, 'disabled', true);
  end if;
  timezone_name := coalesce(nullif(current_setting('app.instance_timezone', true), ''), 'UTC');
  return statement_reminders_at(now(), days, timezone_name);
end
$$;
