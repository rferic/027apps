-- An instance may present a module under another name without touching the
-- package's brand: `name` stays the manifest's name and `public_name` wins when
-- set. The panel writes it; the app reads the effective name from the API.
alter table public.module_registry
  add column public_name text
    check (public_name is null or length(btrim(public_name)) between 1 and 60);
