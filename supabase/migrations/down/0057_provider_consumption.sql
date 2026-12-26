-- Reverses 0057_provider_consumption.sql.
--
-- Both tables own everything the up migration creates (constraints, comments
-- and grants), so dropping them leaves no residue. No other table references
-- them (updated_by is the only foreign key, pointing out to profiles).

drop table if exists public.provider_usage_cache;
drop table if exists public.provider_credentials;
