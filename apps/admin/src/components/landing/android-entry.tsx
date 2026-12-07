import { DownloadButton } from "@/components/landing/download-button";
import { LocaleSync } from "@/components/landing/locale-sync";
import { translator } from "@/lib/landing/i18n";
import { s } from "@/lib/landing-style";
import type { Locale } from "@027apps/i18n/types.js";

/**
 * The app's open link. It carries a host (`open`): the manifest registers
 * hosts, not a bare scheme, so `zero27apps://` alone resolves to no
 * intent-filter and never opens the installed app. The APK beside it is the
 * path when it is not installed yet.
 */
export const ANDROID_APP_DEEP_LINK = "zero27apps://open";

/**
 * Android's entry. `/` never offers the web client here: the visitor gets the
 * app (deep link) and the same APK download the landing serves. Nothing on this
 * page links to `/app`.
 */
export function AndroidEntry({ locale, version }: { locale: Locale; version?: string | null }) {
  const t = translator(locale);

  return (
    <div className="lp dark v2 android-entry">
      <LocaleSync locale={locale} />
      <main className="wrap center-hero">
        <span className="badge">
          <b>●</b> {t("Android")}
        </span>
        <h1 style={s("font-size: 46px; line-height: 1.08")}>{t("027Apps for Android")}</h1>
        <p className="lead">
          {t(
            "Available on Android. Download the signed APK from this page; it installs without an account.",
          )}
        </p>
        <div className="hero-actions">
          <a className="btn primary" href={ANDROID_APP_DEEP_LINK}>
            {t("Open the app")}
          </a>
          <DownloadButton label={t("Download for Android")} version={version} />
        </div>
        <p className="sub">{t("If nothing opens, download the APK below.")}</p>
      </main>
    </div>
  );
}
