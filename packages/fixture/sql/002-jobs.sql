create table job_log (
  id bigserial primary key,
  ran_at timestamptz not null default now()
);

-- Service-only history: the cron writes it as the service role and the app
-- never reads it. RLS with no client policy keeps authenticated users from
-- reading or altering the shared job history (F-12).
alter table job_log enable row level security;

create function job_ping() returns void
language sql
as $$
  insert into job_log default values;
$$;
