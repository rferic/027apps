-- Events 1.1.0 — source projections, dismissal and bridge trace (sprint 27, spec §5.2).
--
-- A `source` event projects a field owned by another module through the
-- EventLinkPort. Its terna (module key, record id, field) is unique among
-- source projections, and dismissing the projection keeps the terna taken so
-- an origin create/update cannot revive it. `event_link_ops` records bridge
-- operations and survives the event removal (no FK to events).
--
-- The three time shapes and the jobs stay in 1.0.0; this migration does not
-- alter them.

alter table events
  add column source_module_key text,
  add column source_record_id text,
  add column source_field text,
  add column dismissed_at timestamptz,
  add column dismissed_by uuid references public.profiles(id) on delete set null;

alter table events
  add constraint events_source_terna check (
    (kind = 'source' and source_module_key is not null
     and source_record_id is not null and source_field is not null)
    or (kind <> 'source' and source_module_key is null
        and source_record_id is null and source_field is null)
  ),
  add constraint events_source_module_key_length
    check (source_module_key is null or length(btrim(source_module_key)) between 1 and 64),
  add constraint events_source_record_id_length
    check (source_record_id is null or length(btrim(source_record_id)) between 1 and 128),
  add constraint events_source_field_length
    check (source_field is null or length(btrim(source_field)) between 1 and 64),
  add constraint events_dismissed_source check (dismissed_at is null or kind = 'source'),
  add constraint events_dismissed_author check ((dismissed_at is null) = (dismissed_by is null));

create unique index events_source_unique
  on events (source_module_key, source_record_id, source_field)
  where kind = 'source';

create table event_link_ops (
  id uuid primary key default gen_random_uuid(),
  source_module_key text not null,
  source_record_id text not null,
  source_field text not null,
  op text not null check (op in ('create','update','remove')),
  actor_id uuid references public.profiles(id) on delete set null,
  outcome text not null check (outcome in ('ok','refused')),
  code text,
  created_at timestamptz not null default now()
);

create index event_link_ops_source
  on event_link_ops (source_module_key, source_record_id, created_at desc);

alter table event_link_ops enable row level security;

create or replace view events_my_events as
  select e.id as event_id
    from events e
   where e.created_by = public.core_current_user_id()
     and e.archived_at is null and e.dismissed_at is null
  union
  select p.event_id
    from event_participants p
    join events e on e.id = p.event_id
   where p.user_id = public.core_current_user_id()
     and e.archived_at is null and e.dismissed_at is null;
