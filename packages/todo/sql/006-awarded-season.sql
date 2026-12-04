-- 1.5.0 — undo refunds the season the completion was awarded in.
--
-- `power_enabled` is a setting that can change at any time, so it cannot say
-- whether a concrete completion added points. The column records the season
-- `award` credited (null when the group was not playing): undo refunds exactly
-- that season and never touches a counter the completion did not write.
alter table todo_tasks add column awarded_season int
  check (awarded_season is null or awarded_season > 0);
