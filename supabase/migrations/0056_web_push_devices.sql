-- Sprint 22 task 12: Web Push subscriptions are one more device platform.
--
-- A browser subscription is a PushSubscription JSON object (endpoint + p256dh
-- and auth keys). It fits the existing `push_token` column (unique, 8..4096
-- chars), so web keeps sharing the per-device master switch, the muted kinds,
-- revocation and the owner/admin listing instead of adding a parallel table.

alter table public.devices drop constraint if exists devices_platform_check;

alter table public.devices
  add constraint devices_platform_check check (platform in ('android', 'ios', 'web'));
