-- Reverse 014-shopping-categories.sql (Finances 1.13.0): remove the eight
-- shopping leaves added in 1.13.0 only when no rule or movement uses them, so
-- a downgrade never breaks existing data. Existing categories are untouched.
delete from categories c
 where c.key in (
    'shopping.home',
    'shopping.sports',
    'shopping.toys',
    'shopping.books',
    'shopping.gifts',
    'shopping.jewelry',
    'shopping.pets',
    'shopping.general'
   )
   and not exists (select 1 from rules r where r.category_key = c.key)
   and not exists (select 1 from movements m where m.category_key = c.key);
