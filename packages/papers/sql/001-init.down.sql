-- Reverse 001-init.sql. Views first (cascade also removes the policies that
-- read them); child tables before parents. The installer drops the schema.
drop view if exists my_papers cascade;
drop view if exists my_paper_holders cascade;
drop table if exists paper_numbers;
drop table if exists papers;
drop table if exists paper_categories;
drop table if exists paper_holders;
