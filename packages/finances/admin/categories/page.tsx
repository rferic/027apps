import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { localizedCatalogue, type LocalizedCatalogue } from "../../src/catalogue";

export interface FinancesCategoriesScreenInjection {
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesCategoriesPageProps {
  context: ModulePageContext;
  /** Injected by the panel wrapper: the searchable read-only category list. */
  Screen?: ComponentType<FinancesCategoriesScreenInjection>;
}

/**
 * Finances → Categories (staging review 2026-12-15): the closed catalogue of
 * 14 groups and 69 leaves with their colour slot and icon key. Read-only and
 * localized; the colours and icons come from the catalogue payload.
 */
export default async function FinancesCategoriesPage({
  context,
  Screen,
}: FinancesCategoriesPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const catalogue = localizedCatalogue(locale);

  return (
    <section aria-labelledby="finances-categories-title" className="flex min-w-0 flex-col gap-4">
      <header className="flex min-w-0 flex-col gap-1">
        <h1 id="finances-categories-title" className="text-base font-bold">
          {tr("Categories")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Closed catalogue of 14 groups and 69 leaves with their icons and colours.")}
        </p>
      </header>
      {Screen ? (
        <Screen catalogue={catalogue} messages={messages} locale={locale} />
      ) : (
        <ul className="flex flex-col gap-2 text-xs">
          {catalogue.groups.map((group) => (
            <li key={group.key} className="rounded-card border border-border bg-surface p-3">
              <span className="font-semibold">{group.label}</span> · {group.key}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
