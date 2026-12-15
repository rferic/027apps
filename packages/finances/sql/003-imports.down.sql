-- Reverse 003-imports.sql. Decisions go before movements, and movements go
-- before imports; their indexes and RLS policies drop with the tables.
-- The installer drops the schema.
drop table if exists movement_decisions;
drop table if exists movements;
drop table if exists imports;
