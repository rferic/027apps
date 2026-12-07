import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the locale cookie: no static shell. */
export const instant = false;

/**
 * Minimal `/app` surface: the shell frame and its empty state. Navigation,
 * session and the module screens arrive with the next task; this page exists
 * so the manifest, the worker and the offline fallback can be installed and
 * exercised on a phone.
 */
export default async function AppHomePage() {
  const locale = await requestLocale();
  const tr = pwaTranslator(locale);

  return (
    <div lang={locale} className="flex w-full flex-col gap-4 px-5 py-6">
      <header className="flex flex-col gap-1">
        <p className="text-[11px] leading-[14px] font-semibold uppercase tracking-[1px] text-muted-foreground">
          {tr("Your space")}
        </p>
        <h1 className="text-[24px] leading-[28px] font-bold tracking-[-0.02em]">027Apps</h1>
      </header>

      <section className="rounded-[16px] border border-border bg-surface p-4">
        <p className="text-[16px] leading-5 font-semibold">{tr("Nothing here yet")}</p>
        <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
          {tr("Your modules will appear here once they are active.")}
        </p>
      </section>

      <aside className="rounded-[16px] border border-border bg-surface p-4">
        <p className="text-[14px] leading-[18px] font-semibold">
          {tr("Install it on your iPhone")}
        </p>
        <p className="mt-1 text-[12px] leading-4 text-muted-foreground">
          {tr("In Safari, open the Share menu and choose Add to Home Screen.")}
        </p>
      </aside>
    </div>
  );
}
