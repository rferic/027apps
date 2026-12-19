-- Reverse 015-other-transfers.sql (Finances 1.14.0): remove the external
-- transfers leaf only when no rule or movement uses it, so a downgrade never
-- breaks existing data.
delete from categories c
 where c.key in (
    'otros.transferencias'
   )
   and not exists (select 1 from rules r where r.category_key = c.key)
   and not exists (select 1 from movements m where m.category_key = c.key);
