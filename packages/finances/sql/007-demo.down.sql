-- Reverse 007-demo.sql. The installer drops the schema if this runs during an
-- uninstall; the hook is removed explicitly for a plain downgrade.
drop function if exists clear_demo();
drop function if exists seed_demo(jsonb);
