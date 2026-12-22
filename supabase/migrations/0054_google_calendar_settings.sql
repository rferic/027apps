-- Google Calendar integration settings for the Dates module (owner decision 232).
--
-- The OAuth client ID and secret belong to the instance, not to a module
-- schema: they are used by the admin routes and the maintenance sync runner,
-- and the secret is encrypted like every other settings secret. Only a
-- super_admin sees or writes this category. The exact redirect URI to register
-- in Google Cloud is <instance origin>/api/v1/dates/google/callback.
--
-- Seeds here and in packages/core/src/settings/catalog.ts must match exactly;
-- the db-tests catalog sync check enforces it.

insert into public.settings_categories (category_key, label, help, icon, sort_order, source) values
  ('integrations', 'Integrations', 'External services such as Google Calendar.', 'link', 80, 'core')
on conflict (category_key) do nothing;

insert into public.settings
  (category_key, key, label, help, value, is_secret, is_public, mcp_access, sort_order)
values
  ('integrations', 'integrations.google_client_id', 'Google OAuth client ID',
   'Web client ID from Google Cloud Console. Authorized redirect URI: <instance origin>/api/v1/dates/google/callback.',
   null, false, false, 'none', 10),
  ('integrations', 'integrations.google_client_secret', 'Google OAuth client secret',
   'Client secret of the Google OAuth web client (secret).',
   null, true, false, 'none', 20)
on conflict (category_key, key) do nothing;
