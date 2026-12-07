import type { Metadata, Viewport } from "next";
import { PwaRegister } from "@/components/pwa/register-service-worker";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { appMetadata, appViewport } from "@/lib/pwa/metadata";
import { requestLocale } from "@/lib/request-locale";
import "./app.css";

/**
 * Manifest, Apple metas and safe-area viewport belong to this layout only:
 * the landing, the panel and the invitation pages never emit them.
 */
export const metadata: Metadata = appMetadata();
export const viewport: Viewport = appViewport();

/** The shell resolves the language from the cookie, so it is request-time. */
export const instant = false;

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const locale = await requestLocale();
  const tr = pwaTranslator(locale);

  return (
    <div className="app-frame flex-1">
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col">{children}</div>
      <PwaRegister
        updateMessage={tr("A new version is available.")}
        updateAction={tr("Update")}
      />
    </div>
  );
}
