-- Reverse 001-init.sql. The membership view first (cascade also removes the
-- policies that read it); children go before their parents; the domains last.
-- The installer drops the schema.
drop view if exists finanzas_my_membership cascade;
drop table if exists categories;
drop table if exists category_groups;
drop table if exists envelopes;
drop table if exists bank_accounts;
drop table if exists member_events;
drop table if exists members;
drop table if exists accounts;
drop domain if exists reimbursable_domain;
drop domain if exists beneficiary_domain;
drop domain if exists cost_type_domain;
drop domain if exists recurring_domain;
drop domain if exists nature_domain;
