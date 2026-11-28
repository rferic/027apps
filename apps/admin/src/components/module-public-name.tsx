"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { setModulePublicName } from "@/lib/module-mutations";
import type { MutationFailure } from "@/lib/mutation-result";

/**
 * The name this instance shows for the module, in the panel and in the app.
 * The package keeps its own name (`defaultName`) as the placeholder and the
 * fallback: an empty field saves `null`, which returns to it. Upgrades never
 * touch this choice, because it lives in the registry, not in the manifest.
 */
export function ModulePublicName({
  moduleKey,
  defaultName,
  publicName,
  messages,
}: {
  moduleKey: string;
  defaultName: string;
  publicName: string | null;
  messages: TranslationMap;
}) {
  const router = useRouter();
  const [value, setValue] = useState(publicName ?? "");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MutationFailure | null>(null);
  const id = "module-public-name";
  const trimmed = value.trim();
  const saved = (publicName ?? "").trim();
  const changed = trimmed !== saved;

  async function save(next: string | null) {
    setPending(true);
    setFailure(null);
    const result = await setModulePublicName(moduleKey, next);
    setPending(false);
    if (!result.ok) {
      setFailure(result);
      return;
    }
    setValue(next ?? "");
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
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={id} className="flex-1">
          <span className="sr-only">{t("Public name", messages)}</span>
          <input
            id={id}
            type="text"
            value={value}
            maxLength={60}
            placeholder={defaultName}
            disabled={pending}
            onChange={(event) => setValue(event.target.value)}
            className="min-h-10 w-full rounded-control border border-border bg-background px-2 text-sm sm:max-w-md"
          />
        </label>
        <button
          type="button"
          disabled={pending || !changed || trimmed === ""}
          onClick={() => void save(trimmed)}
          className="min-h-10 rounded-control bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-50"
        >
          {pending ? t("Saving…", messages) : t("Save", messages)}
        </button>
        <button
          type="button"
          disabled={pending || saved === ""}
          onClick={() => void save(null)}
          className="min-h-10 rounded-control border border-border px-3 text-sm font-semibold disabled:opacity-50"
        >
          {t("Default", messages)}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">{defaultName}</p>
      {failure && (
        <p role="alert" className="text-xs font-semibold text-destructive">
          {t("We couldn't save that change.", messages)}
        </p>
      )}
    </section>
  );
}
