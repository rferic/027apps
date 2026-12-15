-- Reverse 008-category-icons.sql (Finances 1.7.0). Uninstalling drops the
-- schema anyway; a plain downgrade removes the icon and colour slot columns.
alter table categories drop column if exists icon;
alter table category_groups drop column if exists color_slot;
alter table category_groups drop column if exists icon;
