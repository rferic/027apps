import { AppActionsFab, type AppActionItem } from "@/components/app/home/actions-fab";
import { WidgetCards } from "@/components/app/home/widget-cards";
import { EmptyState } from "@/components/app/states";
import { activeModules, uniqueActions } from "@/lib/app/selection";
import { loadAppHome } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import type { AppAction, AppModule, Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale cookie and the server's dashboard: no static shell. */
export const instant = false;

/** The manifest ships English labels; the two that exist get the app's language. */
function actionLabel(action: AppAction, tr: Translator): string {
  if (action.key === "add_expense") return tr("Add expense");
  if (action.key === "new_task") return tr("New task");
  return action.label;
}

function actionItems(modules: readonly AppModule[], tr: Translator): AppActionItem[] {
  return uniqueActions(modules).map((action) => ({
    key: action.key,
    href: `/app/${action.moduleKey}`,
    label: actionLabel(action, tr),
  }));
}

/**
 * Inicio: the profile greeting, one card per dashboard widget of the active
 * modules, and the FAB whose sheet carries the module actions. The server
 * resolves the data; this page never fetches `/api/v1` from the browser.
 */
export default async function AppHomePage() {
  // Resolve the request first: `requireAppSession` waits for `connection()`, so
  // the data load never touches Supabase during prerendering.
  const user = await requireAppSession();
  const [locale, home] = await Promise.all([requestLocale(), loadAppHome()]);
  const tr = pwaTranslator(locale);
  const name = user.displayName.trim() || "027Apps";
  const initial = Array.from(name)[0]?.toUpperCase() ?? "0";
  const modules = activeModules(home.modules);
  const moduleByKey = new Map(modules.map((appModule) => [appModule.key, appModule] as const));
  const widgets = home.widgets.filter((widget) => moduleByKey.has(widget.moduleKey));
  const actions = actionItems(modules, tr);

  return (
    <div className="app-page app-home">
      <header className="app-hello">
        <span className="app-avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="app-hello-text">
          <p className="app-greeting">{tr("Hi,")}</p>
          <h1 className="app-name">{name}</h1>
        </div>
      </header>

      <p className="app-label">{tr("Your space")}</p>

      {modules.length === 0 ? (
        <EmptyState
          title={tr("Nothing here yet")}
          message={tr("Your modules will appear here once they are active.")}
        />
      ) : (
        <WidgetCards widgets={widgets} modules={moduleByKey} tr={tr} />
      )}

      <AppActionsFab actions={actions} labels={{ add: tr("Add"), close: tr("Close") }} />
    </div>
  );
}
