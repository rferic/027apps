import {
  FINANCES_ICON_KEYS,
  FINANCES_ICON_PATHS,
  type FinancesIconKey,
} from "./icons.generated";

export { FINANCES_ICON_KEYS, FINANCES_ICON_PATHS, type FinancesIconKey };

/** Neutral fallback used when an unknown icon key reaches a client. */
export const FINANCES_FALLBACK_ICON = "shapes";

/** True when the stable icon key resolves to a path in the curated palette. */
export function isFinancesIconKey(icon: string | null | undefined): icon is FinancesIconKey {
  return typeof icon === "string" && Object.hasOwn(FINANCES_ICON_PATHS, icon);
}

/** Paths for an icon key; an unknown key falls back to the neutral shape. */
export function financesIconPaths(icon: string | null | undefined): readonly string[] {
  return FINANCES_ICON_PATHS[icon ?? FINANCES_FALLBACK_ICON] ?? FINANCES_ICON_PATHS[FINANCES_FALLBACK_ICON]!;
}
