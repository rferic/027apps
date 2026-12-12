import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { AndroidEntry } from "@/components/landing/android-entry";
import { AppLanding } from "@/components/landing/app-landing";
import { landingMetadata } from "@/lib/landing/metadata";
import { latestAndroidRelease } from "@/lib/android-release";
import { landingRoute } from "@/lib/platform";
import { requestLocale } from "@/lib/request-locale";
import "./landing.css";

/** The language and the platform come from the request, so this route is not static. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return landingMetadata(locale, "app");
}

/**
 * The public site, chosen by platform:
 * - Android: its own entry (deep link + APK); the web client is never offered.
 * - iOS and every desktop: the landing, signed in or not. A member opens `/app`
 *   from the hero or the nav; `/` never redirects them away from the site.
 */
export default async function LandingPage() {
  // Request-time, not prerender: the release lookup keeps a five-minute cache
  // with `Date.now()`, and Next refuses that value while generating the static
  // shell (production returned an error page and the landing went blank).
  await connection();
  const headerStore = await headers();
  const route = landingRoute(headerStore.get("user-agent"));

  const locale = await requestLocale();
  // The version under the download button is the one the button actually
  // serves: the same lookup as `/download/android`, cached five minutes.
  const release = await latestAndroidRelease().catch(() => null);
  const version = release?.versionName ?? null;

  if (route === "android") return <AndroidEntry locale={locale} version={version} />;
  return <AppLanding locale={locale} version={version} platform={route} />;
}
