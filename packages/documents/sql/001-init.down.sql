-- Reverse 001-init.sql. Views first (cascade also removes the policies that
-- read them); child tables before parents. The installer drops the schema.
drop view if exists my_documents cascade;
drop view if exists my_holders cascade;
drop table if exists document_numbers;
drop table if exists documents;
drop table if exists document_categories;
drop table if exists holders;
