-- Reverses 0054_google_calendar_settings.sql.
--
-- Removes the integration settings and their category. Any stored client
-- credentials are dropped with them; the Dates module keeps working without
-- Google Calendar sync.

delete from public.settings where category_key = 'integrations';
delete from public.settings_categories where category_key = 'integrations';
