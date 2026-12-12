import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { AppShell } from "@/components/app/shell";
import { IosInstallGuide } from "@/components/app/install-guide";
import { PwaRegister } from "@/components/pwa/register-service-worker";
import { installGuideLabels } from "@/lib/app/install-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { appMetadata, appViewport } from "@/lib/pwa/metadata";
import { requestLocale } from "@/lib/request-locale";
import { THEME_COOKIE, themeFromCookie } from "@/lib/theme";
import "./app.css";

/**
 * Manifest, Apple metas and safe-area viewport belong to this layout only:
 * the landing, the panel and the invitation pages never emit them.
 */
export const metadata: Metadata = appMetadata();
export const viewport: Viewport = appViewport();

/** The shell resolves the language and the theme, so it is request-time. */
export const instant = false;

/**
 * The web client's frame. It reads the theme cookie and the request language
 * but no session: `/app/offline` is a public shell the worker precaches, so it
 * must render even when Supabase is unreachable. The session guard lives in
 * the protected `(tabs)` layout, and this layout is the only place that may
 * register the worker.
 *
 * The iOS install guide lives here, not behind the session: the visitor who
 * needs it is the one the app area just bounced to `/login`, and the guide is
 * useless inside the tab bar only people already signed in can see.
 */
export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const [locale, cookieStore] = await Promise.all([requestLocale(), cookies()]);
  const theme = themeFromCookie(cookieStore.get(THEME_COOKIE)?.value);
  const tr = pwaTranslator(locale);

  return (
    <>
      <AppShell theme={theme} locale={locale}>
        <IosInstallGuide labels={installGuideLabels(locale)} />
        {children}
      </AppShell>
      <PwaRegister
        updateMessage={tr("A new version is available.")}
        updateAction={tr("Update")}
      />
    </>
  );
}
