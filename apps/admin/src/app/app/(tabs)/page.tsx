import { EmptyState } from "@/components/app/states";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session and the locale cookie: no static shell. */
export const instant = false;

/**
 * Inicio, foundation only: the greeting from the profile and the empty state.
 * The OweNo card, the NotNow widget and the FAB belong to task 05.
 */
export default async function AppHomePage() {
  const [user, locale] = await Promise.all([requireAppSession(), requestLocale()]);
  const tr = pwaTranslator(locale);
  const name = user.displayName.trim() || "027Apps";
  const initial = Array.from(name)[0]?.toUpperCase() ?? "0";

  return (
    <div className="app-page">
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

      <EmptyState
        title={tr("Nothing here yet")}
        message={tr("Your modules will appear here once they are active.")}
      />
    </div>
  );
}
