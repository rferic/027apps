-- Reverse 009-category-palette.sql (Finances 1.8.0): restore the eight shared
-- envelope tokens and the 1.7.0 group colours without touching any other data.
update category_groups as g
   set color_slot = v.color_slot
  from (values
    ('home', 'teal'),
    ('utilities', 'sky'),
    ('food', 'amber'),
    ('vehicle', 'slate'),
    ('health', 'rose'),
    ('family', 'emerald'),
    ('leisure', 'violet'),
    ('shopping', 'indigo'),
    ('finance', 'teal'),
    ('banca', 'emerald'),
    ('internal', 'slate'),
    ('income', 'emerald'),
    ('otros', 'slate'),
    ('trabajo', 'violet')
  ) as v(key, color_slot)
 where g.key = v.key;

alter table category_groups
  drop constraint if exists category_groups_color_slot_check;
alter table category_groups
  add constraint category_groups_color_slot_check
    check (color_slot in ('teal', 'indigo', 'violet', 'amber', 'rose', 'emerald', 'sky', 'slate'));
