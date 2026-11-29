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
 * The names this instance shows for the module, one per language. Only the
 * languages the operator has filled in are listed; the rest fall back to the
 * package's own name (`defaultName`), which is also the placeholder. Adding a
 * language, editing one and deleting one all send a single-key patch, so two
 * admins in two languages never erase each other.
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
  const [adding, setAdding] = useState<Locale | "">("");
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [failure, setFailure] = useState<MutationFailure | null>(null);
  const pending = saving !== null;
  const locales = orderedLocales(locale);
  const entries = locales.filter((code) => (values[code] ?? "").trim() !== "");
  const available = locales.filter((code) => !entries.includes(code));

  async function patch(code: Locale, text: string): Promise<boolean> {
    setSaving(code);
    setFailure(null);
    const result = await setModulePublicNames(moduleKey, {
      [code]: text.trim() === "" ? null : text.trim(),
    });
    setSaving(null);
    if (!result.ok) {
      setFailure(result);
      return false;
    }
    return true;
  }

  async function save(code: Locale) {
    const text = values[code] ?? "";
    if (!(await patch(code, text))) return;
    setValues((current) => ({ ...current, [code]: text.trim() }));
    setSavedValues((current) => ({ ...current, [code]: text.trim() }));
    router.refresh();
  }

  async function remove(code: Locale) {
    if (!(await patch(code, ""))) return;
    setValues((current) => {
      const next = { ...current };
      delete next[code];
      return next;
    });
    setSavedValues((current) => {
      const next = { ...current };
      delete next[code];
      return next;
    });
    router.refresh();
  }

  async function add() {
    if (!adding || newName.trim() === "") return;
    if (!(await patch(adding, newName))) return;
    const code = adding;
    setValues((current) => ({ ...current, [code]: newName.trim() }));
    setSavedValues((current) => ({ ...current, [code]: newName.trim() }));
    setAdding("");
    setNewName("");
    router.refresh();
  }

  return (
    <section
      aria-labelledby="module-public-name-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-3 sm:p-4"
    >
      <h2 id="module-public-name-title" className="text-sm font-semibold">
        {t("Public name", messages)}
      </h2>
      <p className="text-xs text-muted-foreground">
        {t(
          "The name the panel and the app show for the module in that language. A language without a name keeps the module's own name.",
          messages,
        )}
      </p>
      {entries.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("No public names yet.", messages)}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((code) => {
            const id = `module-public-name-${code}`;
            const value = values[code] ?? "";
            const trimmed = value.trim();
            const saved = (savedValues[code] ?? "").trim();
            const changed = trimmed !== saved;
            return (
              <li
                key={code}
                className="flex flex-col gap-2 rounded-control border border-border/70 p-2 sm:flex-row sm:items-end sm:border-0 sm:p-0"
              >
                <label htmlFor={id} className="min-w-0 flex-1">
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
                <div className="flex gap-2 sm:shrink-0">
                  <button
                    type="button"
                    disabled={pending || !changed || trimmed === ""}
                    onClick={() => void save(code)}
                    className="min-h-10 flex-1 rounded-control bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-50 sm:flex-none"
                  >
                    {saving === code ? t("Saving…", messages) : t("Save", messages)}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void remove(code)}
                    className="min-h-10 flex-1 rounded-control border border-border px-3 text-sm font-semibold text-destructive disabled:opacity-50 sm:flex-none"
                  >
                    {t("Delete", messages)}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {available.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-end">
          <label htmlFor="module-public-name-add-locale" className="sm:min-w-40">
            <span className="block text-xs font-semibold text-muted-foreground">
              {t("Language", messages)}
            </span>
            <select
              id="module-public-name-add-locale"
              value={adding}
              disabled={pending}
              onChange={(event) => setAdding(event.target.value as Locale | "")}
              className="min-h-10 w-full rounded-control border border-border bg-background px-2 text-sm"
            >
              <option value="">—</option>
              {available.map((code) => (
                <option key={code} value={code}>
                  {LOCALE_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="module-public-name-add" className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-muted-foreground">
              {t("Name", messages)}
            </span>
            <input
              id="module-public-name-add"
              type="text"
              value={newName}
              maxLength={60}
              placeholder={defaultName}
              disabled={pending}
              onChange={(event) => setNewName(event.target.value)}
              className="min-h-10 w-full rounded-control border border-border bg-background px-2 text-sm"
            />
          </label>
          <button
            type="button"
            disabled={pending || adding === "" || newName.trim() === ""}
            onClick={() => void add()}
            className="min-h-10 w-full rounded-control bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-50 sm:w-auto"
          >
            {saving === adding ? t("Saving…", messages) : t("Add", messages)}
          </button>
        </div>
      )}

      {failure && (
        <p role="alert" className="text-xs font-semibold text-destructive">
          {t("We couldn't save that change.", messages)}
        </p>
      )}
    </section>
  );
}
