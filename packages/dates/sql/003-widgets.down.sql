-- Reverse 003-widgets.sql: drop the dashboard widget resolvers. The events
-- themselves are owned by 1.0.0 and stay untouched.
drop function if exists widget_next(uuid);
drop function if exists widget_upcoming(uuid);
