import type { ReactNode } from "react";
import { iconPath, isIconName, type IconName } from "@027apps/core/icons";
import type { DocumentCategoryColor } from "../../src/catalogue.generated";
import { CategorySelect } from "./category-select";

export function CategoryGlyph({
  icon,
  size = 14,
  className,
}: {
  icon?: IconName;
  size?: number;
  className?: string;
}) {
  const resolved: IconName = isIconName(icon) ? icon : "file";
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      data-category-glyph={resolved}
      className={className}
    >
      <path d={iconPath(resolved)} fill="currentColor" />
    </svg>
  );
}

export interface CategoryStyleOption {
  value: string;
  label: string;
  color?: DocumentCategoryColor;
  icon?: IconName;
}

export interface CategoryStyleGroupOption extends CategoryStyleOption {
  groupKey?: string;
}

/**
 * Coloured icon + always-visible label chip. The label stays in `foreground`
 * (AA on the tinted surface in both themes); the icon and border carry the
 * category tone, so colour is never the only cue.
 */
export function CategoryChip({
  label,
  color,
  icon,
  kind = "category",
  className,
}: {
  label: ReactNode;
  color?: DocumentCategoryColor;
  icon?: IconName;
  kind?: "category" | "group";
  className?: string;
}) {
  const tone = color ?? "slate";
  const glyph = icon ?? (kind === "group" ? "folder" : "file");
  const classes = [
    "paper-chip",
    `paper-tone-${tone}`,
    kind === "group" ? "paper-chip--group" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      className={classes}
      data-category-chip={kind === "category" ? "true" : undefined}
      data-group-chip={kind === "group" ? "true" : undefined}
      data-category-color={tone}
      data-category-icon={glyph}
    >
      <span className="paper-chip-icon">
        <CategoryGlyph icon={glyph} />
      </span>
      <span className="paper-chip-label">{label}</span>
    </span>
  );
}

export interface CatalogueFilterChipLabels {
  group: string;
  category: string;
  allGroups: string;
  allCategories: string;
}

export function CatalogueFilterChips({
  groups,
  categories,
  groupKey,
  categoryKey,
  labels,
  hrefFor,
}: {
  groups: readonly CategoryStyleOption[];
  categories: readonly CategoryStyleGroupOption[];
  groupKey?: string;
  categoryKey?: string;
  labels: CatalogueFilterChipLabels;
  hrefFor: (next: { group_key?: string; category_key?: string }) => string;
}) {
  const visibleCategories = groupKey
    ? categories.filter((category) => category.groupKey === groupKey)
    : categories;
  return (
    <div className="catalogue-filter-chips flex min-w-0 flex-col gap-2" data-filter-chips="true">
      <div
        className="flex min-w-0 flex-col gap-1"
        role="group"
        aria-label={labels.group}
        data-filter-chip-group="group"
      >
        <span className="text-[11px] font-semibold text-muted-foreground">{labels.group}</span>
        <div className="flex flex-wrap gap-1.5">
          <a
            href={hrefFor({ group_key: undefined, category_key: categoryKey })}
            className="catalogue-chip-link"
            data-filter-chip="group"
            data-filter-value=""
            aria-current={!groupKey ? "true" : undefined}
          >
            <CategoryChip kind="group" label={labels.allGroups} color="slate" icon="folder" />
          </a>
          {groups.map((group) => {
            const active = groupKey === group.value;
            const categoryStillInGroup =
              categoryKey &&
              visibleCategories.some((category) => category.value === categoryKey)
                ? categoryKey
                : undefined;
            return (
              <a
                key={group.value}
                href={hrefFor({
                  group_key: active ? undefined : group.value,
                  category_key: active ? categoryKey : categoryStillInGroup,
                })}
                className="catalogue-chip-link"
                data-filter-chip="group"
                data-filter-value={group.value}
                aria-current={active ? "true" : undefined}
              >
                <CategoryChip
                  kind="group"
                  label={group.label}
                  color={group.color}
                  icon={group.icon}
                />
              </a>
            );
          })}
        </div>
      </div>
      <div
        className="flex min-w-0 flex-col gap-1"
        role="group"
        aria-label={labels.category}
        data-filter-chip-group="category"
      >
        <span className="text-[11px] font-semibold text-muted-foreground">{labels.category}</span>
        <div className="flex flex-wrap gap-1.5">
          <a
            href={hrefFor({ group_key: groupKey, category_key: undefined })}
            className="catalogue-chip-link"
            data-filter-chip="category"
            data-filter-value=""
            aria-current={!categoryKey ? "true" : undefined}
          >
            <CategoryChip label={labels.allCategories} color="slate" icon="file" />
          </a>
          {visibleCategories.map((category) => {
            const active = categoryKey === category.value;
            return (
              <a
                key={category.value}
                href={hrefFor({
                  group_key: groupKey,
                  category_key: active ? undefined : category.value,
                })}
                className="catalogue-chip-link"
                data-filter-chip="category"
                data-filter-value={category.value}
                aria-current={active ? "true" : undefined}
              >
                <CategoryChip
                  label={category.label}
                  color={category.color}
                  icon={category.icon}
                />
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface CategoryChoicesProps {
  name: string;
  legend: ReactNode;
  groups: readonly CategoryStyleOption[];
  categories: readonly CategoryStyleGroupOption[];
  defaultValue?: string;
  required?: boolean;
  searchLabel?: string;
  noResultsLabel?: string;
}

/**
 * Accessible searchable category selector for create/edit forms: a compact
 * summary shows the current choice and the grouped catalogue opens on demand
 * with search and 44 px targets. Native radios still submit `name` without
 * client-side JavaScript.
 */
export function CategoryChoices(props: CategoryChoicesProps) {
  return <CategorySelect {...props} />;
}
