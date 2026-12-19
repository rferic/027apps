-- Finances 1.13.0 (owner feedback item 176): add eight shopping leaves
-- to the closed catalogue (home, sports, toys, books, gifts, jewelry, pets and
-- general) after shopping.personal_care inside the shopping group. Generated
-- by packages/finances/scripts/generate-catalogue.mjs from
-- docs/tasks/sprint-26-finanzas/spec.md §5.1; edit the spec and regenerate.
--
-- Purely additive: existing categories, labels, icons and sort_order values
-- stay untouched, the eight rows reuse palette icons and sort_order places
-- them after shopping.personal_care within the shopping group.
insert into categories (key, group_key, label, direction, sort_order, icon)
select v.key, v.group_key, v.label, v.direction, v.sort_order, v.icon
  from (values
    ('shopping.home', 'shopping', 'Home and furniture', 'expense', 38, 'armchair'),
    ('shopping.sports', 'shopping', 'Sports and outdoor', 'expense', 39, 'dumbbell'),
    ('shopping.toys', 'shopping', 'Toys and games', 'expense', 40, 'shapes'),
    ('shopping.books', 'shopping', 'Books and stationery', 'expense', 41, 'book-open'),
    ('shopping.gifts', 'shopping', 'Gifts and flowers', 'expense', 42, 'heart'),
    ('shopping.jewelry', 'shopping', 'Jewellery and accessories', 'expense', 43, 'sparkles'),
    ('shopping.pets', 'shopping', 'Pet supplies', 'expense', 44, 'paw'),
    ('shopping.general', 'shopping', 'General shopping', 'expense', 45, 'shopping-bag')
  ) as v(key, group_key, label, direction, sort_order, icon)
 where not exists (select 1 from categories c where c.key = v.key);
