import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { AppShell } from "@/components/app/shell";
import { PwaRegister } from "@/components/pwa/register-service-worker";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { installPromptCaptureScript } from "@/lib/pwa/install";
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
 */
export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const [locale, cookieStore] = await Promise.all([requestLocale(), cookies()]);
  const theme = themeFromCookie(cookieStore.get(THEME_COOKIE)?.value);
  const tr = pwaTranslator(locale);

  return (
    <>
      {/*
        Capture `beforeinstallprompt` in the first HTML: Chrome can fire it
        before the client entry hydrates, and a missed event means no install
        button. The script defers the browser prompt for our own entry.
      */}
      <script dangerouslySetInnerHTML={{ __html: installPromptCaptureScript() }} />
      <AppShell theme={theme} locale={locale}>
        {children}
      </AppShell>
      <PwaRegister
        updateMessage={tr("A new version is available.")}
        updateAction={tr("Update")}
      />
    </>
  );
}
