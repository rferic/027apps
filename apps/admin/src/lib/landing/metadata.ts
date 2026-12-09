import type { Metadata } from "next";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import { landingHref, landingMessages, ogLocale, type LandingPage } from "./i18n";

/** Title of one landing page, in the language of the request. */
function pageTitle(page: LandingPage, messages: TranslationMap): string {
  switch (page) {
    case "app":
      return t("027Apps — your family app", messages);
    case "selfhost":
      return t("Self-host 027Apps", messages);
    case "ai":
      return t("Connect your AI assistant — 027Apps", messages);
    case "cookies":
      return t("Cookie policy", messages);
  }
}

/** Description of one landing page, in the language of the request. */
function pageDescription(page: LandingPage, messages: TranslationMap): string {
  switch (page) {
    case "app":
      return t(
        "A self-hostable modular platform for families: finances, members and modules on your phone.",
        messages,
      );
    case "selfhost":
      return t(
        "Run 027Apps on your own Vercel and Supabase: the desktop panel, API v1 and MCP.",
        messages,
      );
    case "ai":
      return t(
        "Connect Claude, ChatGPT, Gemini CLI or OpenCode to your 027Apps instance with OAuth: no keys, only what you approve.",
        messages,
      );
    case "cookies":
      return t("The cookies 027Apps uses on the public site and in the panel.", messages);
  }
}

/** Title, description and alternates for one landing page in one language. */
export function landingMetadata(locale: Locale, page: LandingPage): Metadata {
  const messages = landingMessages(locale);
  const title = pageTitle(page, messages);
  const description = pageDescription(page, messages);

  const image = {
    url: "/og/landing.png",
    width: 1200,
    height: 630,
    alt: title,
  };

  return {
    title,
    description,
    openGraph: {
      type: "website",
      siteName: "027Apps",
      title,
      description,
      url: landingHref(locale, page),
      locale: ogLocale(locale),
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
    alternates: { canonical: landingHref(locale, page) },
  };
}
