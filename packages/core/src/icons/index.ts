import { ICONS as GENERATED_ICONS } from "./registry.generated";

/**
 * Shared icon registry (sprint 30, T01). The canonical data lives in
 * `registry.json`; `registry.generated.ts` is its typed copy written by
 * `pnpm icons:generate`, and Android's `AppIcons.kt` is generated from the
 * same source.
 *
 * Every icon is one monochrome SVG path on a 24x24 grid, painted with
 * `currentColor` (fill) by the web components and with the caller's tint on
 * Android.
 */
export interface IconDefinition {
  readonly name: string;
  readonly path: string;
}

export const ICONS = GENERATED_ICONS;

/** Every registry name, in the registry's stable alphabetical order. */
export const ICON_NAMES: readonly IconName[] = ICONS.map((icon) => icon.name);

/** Neutral fallback drawn when an unknown icon name reaches a renderer. */
export const FALLBACK_ICON = "shapes" as const satisfies IconName;

export type IconName = (typeof ICONS)[number]["name"];

const PATHS: ReadonlyMap<string, string> = new Map(
  ICONS.map((icon) => [icon.name, icon.path] as const),
);

/** True when `value` is a name present in the shared registry. */
export function isIconName(value: unknown): value is IconName {
  return typeof value === "string" && PATHS.has(value);
}

/**
 * SVG path data for an icon name. Unknown names fall back to the neutral
 * `shapes` glyph so a stale catalogue row never renders an empty box.
 */
export function iconPath(name: IconName | string | null | undefined): string {
  const path = typeof name === "string" ? PATHS.get(name) : undefined;
  return path ?? PATHS.get(FALLBACK_ICON)!;
}
