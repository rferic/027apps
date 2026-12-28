-- Reverse 002-demo.sql: drop the demo seed and clear hooks. The schema and
-- the rest of the routines functions stay owned by 1.0.0 and are untouched.
drop function if exists clear_demo();
drop function if exists seed_demo(jsonb);
