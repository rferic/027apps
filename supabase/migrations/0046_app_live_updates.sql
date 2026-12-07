-- Sprint 22, task 14: live updates for the web client (SSE) are opt-in.
--
-- The channel keeps one server function open per visible screen, so each
-- instance decides whether it pays that consumption. With the key off,
-- `/app/api/stream` answers 404 and no screen opens a channel; the decision is
-- taken on the server, never by the client.
--
-- The seed here and `packages/core/src/settings/catalog.ts` must match
-- exactly; the db-tests sync check enforces it.

insert into public.settings
  (category_key, key, label, help, value, is_secret, is_public, mcp_access, sort_order)
values
  ('instance', 'app.live_updates', 'Live updates',
   'Refresh open web screens when someone else changes a group or list. An open screen keeps one server function busy while it is visible.',
   'false', false, false, 'none', 50)
on conflict (category_key, key) do nothing;
