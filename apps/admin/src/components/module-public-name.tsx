"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import { LOCALE_LABELS } from "@/lib/locale";
import { setModulePublicNames } from "@/lib/module-mutations";
import type { MutationFailure } from "@/lib/mutation-result";

const LOCALES = Object.keys(LOCALE_LABELS) as Locale[];

/** The panel's own language first, then the canonical order of the rest. */
function orderedLocales(current: Locale): Locale[] {
  return [current, ...LOCALES.filter((locale) => locale !== current)];
}

/**
 * The names this instance shows for the module, one per language: panel and
 * app read `ModuleView.name` already resolved, so what is fixed here is what
 * both show in that language. Every language left empty keeps the package's own
 * name (`defaultName`), which is also the placeholder and the reset target.
 * Upgrades never touch this choice, because it lives in the registry.
 */
export function ModulePublicName({
  moduleKey,
  defaultName,
  publicNames,
  locale,
  messages,
}: {
  moduleKey: string;
  defaultName: string;
  publicNames: Record<string, string>;
  locale: Locale;
  messages: TranslationMap;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(publicNames);
  const [savedValues, setSavedValues] = useState<Record<string, string>>(publicNames);
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<MutationFailure | null>(null);
  const pending = saving !== null;
  const locales = orderedLocales(locale);

  /** The whole map, as the API takes it: a blank language goes back to factory. */
  function payload(next: Record<string, string>): Record<string, string | null> {
    const names: Record<string, string | null> = {};
    for (const code of LOCALES) {
      const text = (next[code] ?? "").trim();
      names[code] = text === "" ? null : text;
    }
    return names;
  }

  async function save(code: Locale, next: Record<string, string>) {
    setSaving(code);
    setFailure(null);
    const result = await setModulePublicNames(moduleKey, payload(next));
    setSaving(null);
    if (!result.ok) {
      setFailure(result);
      return;
    }
    setValues(next);
    setSavedValues(next);
    router.refresh();
  }

  return (
    <section
      aria-labelledby="module-public-name-title"
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="module-public-name-title" className="text-sm font-semibold">
        {t("Public name", messages)}
      </h2>
      <ul className="flex flex-col gap-2">
        {locales.map((code) => {
          const id = `module-public-name-${code}`;
          const value = values[code] ?? "";
          const trimmed = value.trim();
          const saved = (savedValues[code] ?? "").trim();
          const changed = trimmed !== saved;
          return (
            <li key={code} className="flex flex-wrap items-end gap-2">
              <label htmlFor={id} className="flex-1">
                <span className="block text-xs font-semibold text-muted-foreground">
                  {LOCALE_LABELS[code]}
                </span>
                <input
                  id={id}
                  type="text"
                  value={value}
                  maxLength={60}
                  placeholder={defaultName}
                  disabled={pending}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [code]: event.target.value }))
                  }
                  className="min-h-10 w-full rounded-control border border-border bg-background px-2 text-sm"
                />
              </label>
              <button
                type="button"
                disabled={pending || !changed || trimmed === ""}
                onClick={() => void save(code, values)}
                className="min-h-10 rounded-control bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-50"
              >
                {saving === code ? t("Saving…", messages) : t("Save", messages)}
              </button>
              <button
                type="button"
                disabled={pending || saved === ""}
                onClick={() => void save(code, { ...values, [code]: "" })}
                className="min-h-10 rounded-control border border-border px-3 text-sm font-semibold disabled:opacity-50"
              >
                {t("Default", messages)}
              </button>
            </li>
          );
        })}
      </ul>
      {failure && (
        <p role="alert" className="text-xs font-semibold text-destructive">
          {t("We couldn't save that change.", messages)}
        </p>
      )}
    </section>
  );
}
