-- Reverses 0056_web_push_devices.sql.
--
-- Web Push device rows cannot exist under the old platform constraint. In a
-- rollback they are dropped: a browser can subscribe again when the feature
-- returns, and keeping the row would block the constraint.
delete from public.devices where platform = 'web';

alter table public.devices drop constraint if exists devices_platform_check;

alter table public.devices
  add constraint devices_platform_check check (platform in ('android', 'ios'));
