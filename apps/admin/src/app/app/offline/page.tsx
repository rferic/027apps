import { OfflineState } from "@/components/app/states";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the locale cookie: no static shell. */
export const instant = false;

/**
 * Fallback the worker serves when a navigation fails offline. It is the shell
 * only: no data is invented, and retrying is a link back to `/app` so it works
 * without JavaScript.
 */
export default async function AppOfflinePage() {
  const locale = await requestLocale();
  const tr = pwaTranslator(locale);

  return (
    <div className="app-offline-page">
      <OfflineState
        title={tr("No connection")}
        message={tr("The shell is saved. Balances, tasks and movements come back when you reconnect.")}
        retryLabel={tr("Try again")}
        retryHref="/app"
      />
    </div>
  );
}
