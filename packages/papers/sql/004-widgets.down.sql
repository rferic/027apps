-- Reverse 004-widgets.sql: drop the two dashboard widget functions.
drop function if exists widget_summary(uuid);
drop function if exists widget_metric(uuid);
