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
    <div
      lang={locale}
      className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center"
    >
      <p className="text-[26px] leading-[30px] font-extrabold tracking-[-0.03em]">027Apps</p>
      <p className="text-[16px] leading-5 font-semibold">{tr("No connection")}</p>
      <p className="max-w-[280px] text-[12px] leading-4 text-muted-foreground">
        {tr("The shell is saved. Balances, tasks and movements come back when you reconnect.")}
      </p>
      <a
        href="/app"
        className="mt-2 inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground"
      >
        {tr("Try again")}
      </a>
    </div>
  );
}
