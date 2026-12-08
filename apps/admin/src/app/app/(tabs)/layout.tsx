import type { ReactNode } from "react";
import { AppProviders } from "@/components/app/providers";
import { AppTabs } from "@/components/app/tabs";
import { IosInstallGuide } from "@/components/app/install-guide";
import { PwaInstallEntry } from "@/components/pwa/install-entry";
import { PwaSessionCacheGuard } from "@/components/pwa/session-cache-guard";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import { profileThemeScript } from "@/lib/theme";

/** The tab bar resolves the session, its labels and the profile theme per request. */
export const instant = false;

/**
 * The protected three-tab surface. A route group keeps the URLs at `/app`,
 * `/app/modules` and `/app/settings`, while `/app/offline` stays outside and
 * renders without a session. The bar is links and its selected state comes from
 * the pathname, so no tab state lives in memory.
 */
export default async function TabsLayout({ children }: { children: ReactNode }) {
  const [user, locale] = await Promise.all([requireAppSession(), requestLocale()]);
  const tr = pwaTranslator(locale);

  return (
    <>
      {/* The profile theme wins over the cookie before the first paint. */}
      <script dangerouslySetInnerHTML={{ __html: profileThemeScript(user.theme) }} />
      <PwaSessionCacheGuard userId={user.id} />
      <AppProviders
        theme={user.theme}
        locale={locale}
        offlineTitle={tr("No connection")}
        offlineMessage={tr("The shell is saved. Balances, tasks and movements come back when you reconnect.")}
      >
        <div className="app-tabs-layout">
          <main id="content" className="app-content">
            <PwaInstallEntry
              labels={{
                title: tr("Install 027Apps"),
                available: tr(
                  "Add 027Apps to your Home screen and open it without the browser.",
                ),
                unavailable: tr(
                  "Your browser does not offer installing this app right now. Open its menu and choose Install app or Add to Home screen.",
                ),
                install: tr("Install app"),
                dismiss: tr("Got it"),
              }}
            />
            <IosInstallGuide
              labels={{
                title: tr("Install 027Apps"),
                intro: tr("In Safari, open the Share menu and choose Add to Home Screen."),
                steps: [
                  { title: tr("Share"), detail: tr("In Safari's bottom bar.") },
                  {
                    title: tr("Add to Home Screen"),
                    detail: tr("Swipe the sheet until you find it."),
                  },
                  {
                    title: tr("Open 027Apps from its icon"),
                    detail: tr("It opens without Safari's bars."),
                  },
                ],
                dismiss: tr("Got it"),
              }}
            />
            {children}
          </main>
          <AppTabs
            labels={{
              navigation: tr("Main navigation"),
              home: tr("Home"),
              modules: tr("Modules"),
              settings: tr("Settings"),
            }}
          />
        </div>
      </AppProviders>
    </>
  );
}
