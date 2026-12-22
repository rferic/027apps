import type { ReactNode } from "react";
import type {
  DocumentCategoryColor,
  DocumentCategoryIcon,
} from "../../src/catalogue.generated";

/**
 * Minimal stroke icon set shared by the panel and the PWA (and mirrored by the
 * Android `PaperCategoryStyle.kt`). Every icon uses the same 24 × 24 grid and
 * `currentColor`, so the coloured chip controls its tone.
 */
export const CATEGORY_ICON_PATHS: Record<DocumentCategoryIcon, readonly string[]> = {
  user: [
    "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
    "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  ],
  "id-card": [
    "M3 5h18v14H3z",
    "M15 9h3",
    "M15 13h3",
    "M7 15a2 2 0 0 1 4 0",
    "M9 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  passport: [
    "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z",
    "M12 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    "M8 15h8",
    "M5 20h14",
  ],
  car: [
    "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
    "M9 17h6",
    "M7 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    "M17 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  "heart-pulse": [
    "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z",
    "M3.2 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.3",
  ],
  syringe: [
    "m18 2 4 4",
    "m17 7 3-3",
    "M19 9 8.7 19.3a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5",
    "m9 11 4 4",
    "m5 19-3 3",
    "m14 4 6 6",
  ],
  "clipboard-check": [
    "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",
    "M9 2h6v4H9z",
    "m9 14 2 2 4-4",
  ],
  shield: [
    "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
    "m9 12 2 2 4-4",
  ],
  "file-badge": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "m9 15 2 2 4-4",
  ],
  "file-pen": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "m10 17 5-5 2 2-5 5h-2v-2z",
  ],
  umbrella: [
    "M22 12a10 10 0 0 0-20 0z",
    "M12 12v7a2 2 0 0 0 4 0",
  ],
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M9 21v-6h6v6"],
  key: [
    "M11 12a5.5 5.5 0 1 0-7.8 7.8A5.5 5.5 0 0 0 11 12z",
    "m11 12 9-9",
    "m17 6 3 3",
    "m14 9 3 3",
  ],
  scroll: [
    "M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M8 7h8",
    "M8 11h8",
    "M8 15h5",
  ],
  zap: ["M13 2 3 14h8l-1 8 10-12h-8z"],
  plane: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"],
  stamp: [
    "M5 22h14",
    "M19.3 13.7A2.5 2.5 0 0 0 17 13H7a3 3 0 0 0-3 3v2h16v-2a3 3 0 0 0-.7-2.3z",
    "M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13",
  ],
  stethoscope: [
    "M6 3v6a4 4 0 0 0 8 0V3",
    "M10 17v1a4 4 0 0 0 8 0v-4",
    "M20 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  ],
  file: [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "M8 13h8",
    "M8 17h6",
  ],
  folder: [
    "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  ],
};

export function CategoryGlyph({
  icon,
  size = 14,
  className,
}: {
  icon?: DocumentCategoryIcon;
  size?: number;
  className?: string;
}) {
  const resolved = icon && CATEGORY_ICON_PATHS[icon] ? icon : "file";
  const paths = CATEGORY_ICON_PATHS[resolved];
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      data-category-glyph={resolved}
      className={className}
    >
      {paths.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

export interface CategoryStyleOption {
  value: string;
  label: string;
  color?: DocumentCategoryColor;
  icon?: DocumentCategoryIcon;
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
  icon?: DocumentCategoryIcon;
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
}

/**
 * Accessible radio-chip selector for create/edit forms: every category shows
 * its colour and icon grouped under its group, and the native radio inputs
 * submit `name` without client-side JavaScript.
 */
export function CategoryChoices({
  name,
  legend,
  groups,
  categories,
  defaultValue = "",
  required = true,
}: CategoryChoicesProps) {
  return (
    <fieldset className="app-paper-choices flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-1 text-xs font-semibold">{legend}</legend>
      {groups.map((group) => {
        const own = categories.filter((category) => category.groupKey === group.value);
        if (own.length === 0) return null;
        return (
          <div key={group.value} className="flex min-w-0 flex-col gap-1.5" data-category-group={group.value}>
            <CategoryChip kind="group" label={group.label} color={group.color} icon={group.icon} />
            <div className="flex flex-wrap gap-1.5">
              {own.map((category) => (
                <label key={category.value} className="paper-choice">
                  <input
                    type="radio"
                    name={name}
                    value={category.value}
                    required={required}
                    defaultChecked={category.value === defaultValue}
                    className="paper-choice-input"
                  />
                  <span
                    className={`paper-chip paper-tone-${category.color ?? "slate"}`}
                    data-category-chip="true"
                    data-category-color={category.color ?? "slate"}
                    data-category-icon={category.icon ?? "file"}
                  >
                    <span className="paper-chip-icon">
                      <CategoryGlyph icon={category.icon} />
                    </span>
                    <span className="paper-chip-label">{category.label}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
