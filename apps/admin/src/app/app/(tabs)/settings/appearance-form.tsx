"use client";

import { useState, useTransition } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { applyAppearance, localeCookie, type Appearance } from "@/lib/app/appearance";
import { themeCookie, type Theme } from "@/lib/theme";
import { saveAppearanceAction } from "./actions";

/**
 * A language is listed in its own language, as in the app: an endonym is what
 * its speaker recognizes, never an ISO code.
 */
export const LOCALE_NAMES: ReadonlyArray<readonly [Locale, string]> = [
  ["en", "English"],
  ["es", "Español"],
  ["ca", "Català"],
  ["it", "Italiano"],
  ["fr", "Français"],
  ["de", "Deutsch"],
  ["pt", "Português"],
  ["gl", "Galego"],
  ["eu", "Euskara"],
];

export interface AppearanceLabels {
  language: string;
  theme: string;
  system: string;
  light: string;
  dark: string;
  failed: string;
}

const THEME_OPTIONS: ReadonlyArray<readonly [Theme, keyof Pick<AppearanceLabels, "system" | "light" | "dark">]> = [
  ["system", "system"],
  ["light", "light"],
  ["dark", "dark"],
];

/**
 * The language and theme chooser. A change applies to the document at once —
 * class, `lang` and both preference cookies — and is persisted by a server
 * action whose `refresh()` re-renders the route in the same response. Nothing
 * reloads the page; a failed write rolls the UI back.
 */
export function AppearanceForm({
  theme,
  locale,
  labels,
}: {
  theme: Theme;
  locale: Locale;
  labels: AppearanceLabels;
}) {
  const [current, setCurrent] = useState<Appearance>({ theme, locale });
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function apply(next: Appearance) {
    applyAppearance(document.documentElement, next);
    document.cookie = themeCookie(next.theme);
    document.cookie = localeCookie(next.locale);
  }

  function change(next: Appearance) {
    const previous = current;
    setCurrent(next);
    setFailed(false);
    apply(next);
    startTransition(async () => {
      const result = await saveAppearanceAction(next.theme, next.locale);
      if (!result.ok) {
        setCurrent(previous);
        setFailed(true);
        apply(previous);
      }
    });
  }

  return (
    <section className="app-settings-card">
      <div className="app-settings-row">
        <label className="app-settings-name" htmlFor="app-language">
          {labels.language}
        </label>
        <select
          id="app-language"
          className="app-settings-select"
          value={current.locale}
          disabled={pending}
          onChange={(event) => change({ ...current, locale: event.target.value as Locale })}
        >
          {LOCALE_NAMES.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="app-settings-row">
        <label className="app-settings-name" htmlFor="app-theme">
          {labels.theme}
        </label>
        <select
          id="app-theme"
          className="app-settings-select"
          value={current.theme}
          disabled={pending}
          onChange={(event) => change({ ...current, theme: event.target.value as Theme })}
        >
          {THEME_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {labels[label]}
            </option>
          ))}
        </select>
      </div>
      {failed ? (
        <p role="alert" className="app-settings-error">
          {labels.failed}
        </p>
      ) : null}
    </section>
  );
}
