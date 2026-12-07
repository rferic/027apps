import { EmptyState } from "@/components/app/states";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session and the locale cookie: no static shell. */
export const instant = false;

/**
 * Módulos, foundation only: the grid and the module data belong to task 05.
 * The empty state is what a signed-in profile sees until then.
 */
export default async function AppModulesPage() {
  const [, locale] = await Promise.all([requireAppSession(), requestLocale()]);
  const tr = pwaTranslator(locale);

  return (
    <div className="app-page">
      <header className="app-page-head">
        <h1 className="app-page-title">{tr("Modules")}</h1>
      </header>

      <EmptyState
        title={tr("Nothing here yet")}
        message={tr("Your modules will appear here once they are active.")}
      />
    </div>
  );
}
