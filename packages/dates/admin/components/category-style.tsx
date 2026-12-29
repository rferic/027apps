import type { ReactNode } from "react";
import { iconPath, isIconName, type IconName } from "@027apps/core/icons";
import type { EventCategoryColor } from "../../src/catalogue.generated";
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
  const resolved: IconName = isIconName(icon) ? icon : "tag";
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
  color?: EventCategoryColor;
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
  color?: EventCategoryColor;
  icon?: IconName;
  kind?: "category" | "group";
  className?: string;
}) {
  const tone = color ?? "slate";
  const glyph = icon ?? (kind === "group" ? "folder" : "tag");
  const classes = [
    "dates-chip",
    `dates-tone-${tone}`,
    kind === "group" ? "dates-chip--group" : "",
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
      <span className="dates-chip-icon">
        <CategoryGlyph icon={glyph} />
      </span>
      <span className="dates-chip-label">{label}</span>
    </span>
  );
}

export interface CategoryChoicesProps {
  name: string;
  legend: ReactNode;
  groups: readonly CategoryStyleOption[];
  categories: readonly CategoryStyleGroupOption[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  searchLabel?: string;
  noResultsLabel?: string;
}

/**
 * Accessible searchable category selector for create/edit forms: the current
 * choice stays visible in a summary and the grouped catalogue opens on demand
 * with a search box and 44 px targets. Native radio inputs still submit `name`
 * without client-side JavaScript. Pass `value`/`onChange` to control it from a
 * client form; omit them for a server-rendered default.
 */
export function CategoryChoices(props: CategoryChoicesProps) {
  return <CategorySelect {...props} />;
}
