import Link from "next/link";
import { BrandLockup } from "@/components/landing/brand-lockup";
import { landingHref, translator } from "@/lib/landing/i18n";
import { s } from "@/lib/landing-style";
import type { Locale } from "@027apps/i18n/types.js";

/**
 * Single footer for the public site. The three pages used to carry slightly
 * different link lists; this keeps the same links on all of them.
 */
export function PublicFooter({ locale }: { locale: Locale }) {
  const t = translator(locale);
  return (
    <footer className="wrap footer">
      <div className="row">
        <span className="lockup footer-brand">
          <BrandLockup height={17} />
        </span>
        <span>
          <a href="https://github.com/rferic/027apps">GitHub</a> ·{" "}
          <Link href={landingHref(locale, "app")}>{t("Family app")}</Link> ·{" "}
          <Link href={landingHref(locale, "selfhost")}>{t("Self-host")}</Link> ·{" "}
          <Link href={landingHref(locale, "ai")}>{t("AI integration")}</Link> ·{" "}
          <Link href="/panel" prefetch={false}>{t("Open panel")}</Link> ·{" "}
          <Link href="/cookies">{t("Cookies")}</Link> · MIT
        </span>
      </div>
      <div className="row" style={s("margin-top: 14px; opacity: .8")}>
        <span>{t("Your group, your apps, your data.")}</span>
        <span>{t("Made for your family.")}</span>
      </div>
    </footer>
  );
}
