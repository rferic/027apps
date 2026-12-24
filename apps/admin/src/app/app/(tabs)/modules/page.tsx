import { ModuleList } from "@/components/app/modules/module-list";
import { activeModules, actionHref, actionLabel, uniqueActions } from "@/lib/app/selection";
import { loadAppModulesWithWidgets } from "@/lib/app/modules";
import { activeModulesLabel, modulesWithStatus } from "@/lib/app/module-status";
import { requireAppSession } from "@/lib/app/session";
import { loadModuleMessages } from "@/lib/module-messages";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { TranslationMap } from "@027apps/i18n/types.js";

/** Reads the session, the module list and the status widgets per request. */
export const instant = false;

/**
 * Módulos: the approved live list (direction B). The panel's catalogue order,
 * only active modules, one row per module with its own icon/colour and the
 * live status from the same dashboard widget Inicio already reads. From eight
 * active modules the rows compact and search + «With news» appear. The Add dock
 * opens the active modules' actions. No store: a module appears when an
 * administrator activates it.
 */
export default async function AppModulesPage() {
  // Resolve the request first: `requireAppSession` waits for `connection()`, so
  // the data load never touches Supabase during prerendering.
  await requireAppSession();
  const [locale, home] = await Promise.all([requestLocale(), loadAppModulesWithWidgets()]);
  const tr = pwaTranslator(locale);
  const active = activeModules(home.modules);

  const translations = new Map<string, TranslationMap>();
  await Promise.all(
    active.map(async (appModule) => {
      translations.set(appModule.key, await loadModuleMessages(appModule.key, locale));
    }),
  );

  const rows = modulesWithStatus(active, home.widgets, { locale, tr, translations });
  const actions = uniqueActions(active).map((action) => ({
    key: action.key,
    href: actionHref(action),
    label: actionLabel(action, tr),
  }));

  return (
    <div className="app-page app-modules-page">
      <header className="app-page-head">
        <div className="app-page-head-text">
          <h1 className="app-page-title">{tr("Modules")}</h1>
          <p className="app-page-sub">{activeModulesLabel(active.length, tr)}</p>
        </div>
      </header>
      <ModuleList
        rows={rows}
        actions={actions}
        labels={{
          searchLabel: tr("Search modules"),
          searchPlaceholder: tr("Search by name or status"),
          clearSearch: tr("Clear search"),
          withNews: tr("With news"),
          resultCount: tr("{count} of {total} modules"),
          noResultsTitle: tr("No results"),
          noResultsBody: tr("No module matches the search or filter."),
          clearFilters: tr("Clear filters"),
          add: tr("Add"),
          close: tr("Close"),
          emptyTitle: tr("No modules yet"),
          emptyBody: tr("Ask an administrator to activate one for you. When they do, it appears here."),
          emptyNote: tr("The app has no store: modules are activated by whoever runs the instance."),
        }}
      />
    </div>
  );
}
