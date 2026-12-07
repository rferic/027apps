import Link from "next/link";
import { EmptyState } from "@/components/app/states";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** The 404 follows the request language, like every other app page. */
export const instant = false;

/** A readable 404 inside the tabs layout, never the browser's blank page. */
export default async function AppNotFound() {
  const locale = await requestLocale();
  const tr = pwaTranslator(locale);

  return (
    <div className="app-page">
      <EmptyState
        title={tr("Nothing here yet")}
        message={tr("This module is not available.")}
      />
      <Link className="app-retry" href="/app/modules">
        {tr("Back to modules")}
      </Link>
    </div>
  );
}
