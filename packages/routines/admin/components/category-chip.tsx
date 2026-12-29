import type { ReactNode } from "react";
import { iconPath, isIconName, type IconName } from "@027apps/core/icons";
import type { RoutineCategoryColor } from "../../src/catalogue";

/** Shared-palette glyph for a Routines category (24 px, currentColor). */
export function RoutineGlyph({
  icon,
  size = 14,
}: {
  icon?: IconName | string;
  size?: number;
}) {
  const resolved: IconName = isIconName(icon) ? icon : "tag";
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      data-routine-glyph={resolved}
    >
      <path d={iconPath(resolved)} fill="currentColor" />
    </svg>
  );
}

/** Category chip: tone colour from the shared tokens plus the palette icon. */
export function RoutineChip({
  label,
  color,
  icon,
  className,
}: {
  label: ReactNode;
  color: RoutineCategoryColor;
  icon: IconName | string;
  className?: string;
}) {
  return (
    <span
      className={`dates-chip dates-tone-${color}${className ? ` ${className}` : ""}`}
      data-routine-chip="true"
      data-category-chip="true"
      data-category-color={color}
      data-category-icon={icon}
    >
      <span className="dates-chip-icon">
        <RoutineGlyph icon={icon} />
      </span>
      <span className="dates-chip-label">{label}</span>
    </span>
  );
}
