import { ModuleGrid } from "@/components/app/modules/module-grid";
import { EmptyState } from "@/components/app/states";
import { activeModules } from "@/lib/app/selection";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session and the module list per request: no static grid. */
export const instant = false;

/**
 * Módulos: the panel's catalogue order, only active modules, and one card that
 * opens `/app/<key>`. No store: a module appears when an administrator
 * activates it.
 */
export default async function AppModulesPage() {
  // Resolve the request first: `requireAppSession` waits for `connection()`, so
  // the data load never touches Supabase during prerendering.
  await requireAppSession();
  const [locale, modules] = await Promise.all([requestLocale(), loadAppModules()]);
  const tr = pwaTranslator(locale);
  const active = activeModules(modules);

  return (
    <div className="app-page">
      <header className="app-page-head">
        <div className="app-page-head-text">
          <h1 className="app-page-title">{tr("Modules")}</h1>
          <p className="app-page-sub">{tr("Only your active modules")}</p>
        </div>
      </header>

      {active.length === 0 ? (
        <EmptyState
          title={tr("Nothing here yet")}
          message={tr("Nothing to open yet. Ask an administrator to grant you a module.")}
        />
      ) : (
        <>
          <ModuleGrid modules={active} />
          <p className="app-mod-note">
            {tr(
              "A new module appears when an administrator activates it. The app has no store.",
            )}
          </p>
        </>
      )}
    </div>
  );
}
