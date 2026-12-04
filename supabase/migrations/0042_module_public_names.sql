-- A module's public name is fixed per language: `public_names[locale]` wins for
-- that language and every other one keeps the manifest's `name`. #169 carried a
-- single `public_name` for all of them, so it is copied to the nine supported
-- languages first (today's behaviour, preserved) and the old column goes.
alter table public.module_registry
  add column public_names jsonb not null default '{}'::jsonb;

update public.module_registry
   set public_names = (
     select jsonb_object_agg(entry, btrim(public_name))
       from unnest(array['en', 'es', 'ca', 'it', 'fr', 'de', 'pt', 'gl', 'eu']::text[]) as entry
   )
 where public_name is not null
   and btrim(public_name) <> '';

alter table public.module_registry drop column public_name;
