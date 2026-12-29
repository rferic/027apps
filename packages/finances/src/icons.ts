import {
  FALLBACK_ICON,
  iconPath,
  isIconName,
  type IconName,
} from "@027apps/core/icons";

/**
 * Finances catalogue icons resolve through the shared palette
 * (`@027apps/core/icons`); this module keeps the package's small helpers as
 * thin aliases to that registry.
 */
export const FINANCES_FALLBACK_ICON: IconName = FALLBACK_ICON;

export type FinancesIconKey = IconName;

/** True when the stable icon key resolves in the shared registry. */
export function isFinancesIconKey(icon: string | null | undefined): icon is FinancesIconKey {
  return isIconName(icon);
}

/** Paths for an icon key; an unknown key falls back to the neutral shape. */
export function financesIconPaths(icon: string | null | undefined): readonly string[] {
  return [iconPath(isIconName(icon) ? icon : FINANCES_FALLBACK_ICON)];
}
