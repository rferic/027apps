import Link from "next/link";
import { PanelIcon } from "@/components/landing/action-icons";
import { BrandLockup } from "@/components/landing/brand-lockup";
import { GitHubIcon } from "@/components/landing/github-icon";
import { LanguageMenu } from "@/components/landing/language-menu";
import { landingHref, translator } from "@/lib/landing/i18n";
import type { Locale } from "@027apps/i18n/types.js";

export type PublicNavPage = "app" | "selfhost" | "ai";

/**
 * The three public destinations, in one fixed order. Every public page renders
 * this same list so a visitor can move between the family app, self-hosting and
 * AI integration without the menu changing under them.
 */
const ITEMS: readonly { page: PublicNavPage; label: string }[] = [
  { page: "app", label: "Family app" },
  { page: "selfhost", label: "Self-host" },
  { page: "ai", label: "AI integration" },
];

/**
 * Single navigation for the public site (`/`, `/self-host`, `/integrations/ai`).
 * The `active` page carries `aria-current="page"`; the language selector and the
 * panel entry keep the same slot on every page. On mobile the links collapse to
 * the lockup and the language selector, exactly as the old nav did.
 */
export function PublicNav({ locale, active }: { locale: Locale; active: PublicNavPage }) {
  const t = translator(locale);
  return (
    <nav className="nav">
      <Link className="brand lockup" href={landingHref(locale, "app")}>
        <BrandLockup />
      </Link>
      <div className="links">
        {ITEMS.map(({ page, label }) => (
          <Link
            key={page}
            href={landingHref(locale, page)}
            aria-current={page === active ? "page" : undefined}
          >
            {t(label)}
          </Link>
        ))}
      </div>
      <div className="actions">
        <LanguageMenu locale={locale} label={t("Language")} />
        <a
          className="btn ghost icon-btn"
          href="https://github.com/rferic/027apps"
          aria-label="GitHub"
        >
          <GitHubIcon />
        </a>
        <Link className="btn primary" href="/panel" prefetch={false}>
          <PanelIcon />{" "}{t("Open panel")}
        </Link>
      </div>
    </nav>
  );
}
