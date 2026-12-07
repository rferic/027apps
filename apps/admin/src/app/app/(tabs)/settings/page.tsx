import { EmptyState } from "@/components/app/states";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session and the locale cookie: no static shell. */
export const instant = false;

/**
 * Ajustes, foundation only: language, theme, notifications and the rest are
 * task 11. The tab must already respond, so it renders its heading and state.
 */
export default async function AppSettingsPage() {
  const [, locale] = await Promise.all([requireAppSession(), requestLocale()]);
  const tr = pwaTranslator(locale);

  return (
    <div className="app-page">
      <header className="app-page-head">
        <h1 className="app-page-title">{tr("Settings")}</h1>
      </header>

      <EmptyState message={tr("Your settings will appear here.")} />
    </div>
  );
}
