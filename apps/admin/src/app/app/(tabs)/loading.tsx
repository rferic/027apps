import { LoadingState } from "@/components/app/states";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** The loading label follows the request language. */
export const instant = false;

export default async function AppLoading() {
  const locale = await requestLocale();
  const tr = pwaTranslator(locale);

  return <LoadingState label={tr("Loading…")} />;
}
