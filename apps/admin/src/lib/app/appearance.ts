import type { Locale } from "@027apps/i18n/types.js";
import { applyTheme, type Theme, type ThemeRoot } from "@/lib/theme";

/**
 * The appearance pair the profile stores: the language and the theme. Both are
 * preferences of the account, not of this browser, so the chooser persists them
 * and also aligns the two public cookies the request reads before paint.
 */
export interface Appearance {
  theme: Theme;
  locale: Locale;
}

/** The document root the change writes to; extracted so it is testable. */
export interface AppearanceRoot extends ThemeRoot {
  lang: string;
}

/**
 * Applies an appearance to the document immediately. It is what makes the
 * change visible without a reload: the class and `lang` are set before the
 * server's re-render arrives, and the re-render then confirms it everywhere.
 */
export function applyAppearance(root: AppearanceRoot, next: Appearance): void {
  applyTheme(root, next.theme);
  root.lang = next.locale;
}

/** Preference cookie for the language; never HttpOnly, the switcher writes it. */
export function localeCookie(locale: Locale): string {
  return `027_locale=${locale}; Path=/; SameSite=Lax; Max-Age=31536000`;
}
