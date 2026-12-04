-- The catalogue order is the instance's, not the install date's: the panel
-- moves a module up or down and the app's home follows the same list. The
-- column starts at 0 for every row, and the backfill keeps today's visible
-- order (`installed_at desc, key desc`) so nothing jumps on the first load.
alter table public.module_registry
  add column sort_order integer not null default 0;

update public.module_registry m
   set sort_order = r.position
  from (
    select key, row_number() over (order by installed_at desc, key desc) - 1 as position
      from public.module_registry
  ) r
 where r.key = m.key;
