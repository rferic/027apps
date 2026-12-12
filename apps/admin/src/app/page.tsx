import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AndroidEntry } from "@/components/landing/android-entry";
import { AppLanding } from "@/components/landing/app-landing";
import { landingMetadata } from "@/lib/landing/metadata";
import { latestAndroidRelease } from "@/lib/android-release";
import { hasSupabaseSessionCookie, landingRoute } from "@/lib/platform";
import { requestLocale } from "@/lib/request-locale";
import "./landing.css";

/** The language and the platform come from the request, so this route is not static. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return landingMetadata(locale, "app");
}

/**
 * The entry point, chosen by platform:
 * - Android: the app (deep link + APK); the web client is never offered.
 * - iOS with a session: `/app`, so a member is inside without searching. The
 *   proxy answers this one with a real 307 before the page renders; the
 *   redirect here is the fallback if the edge ever skips `/`.
 * - iOS without a session, and every desktop: the landing, with the fixed app
 *   entry on iOS so a member can still find it.
 */
export default async function LandingPage() {
  // Request-time, not prerender: the release lookup keeps a five-minute cache
  // with `Date.now()`, and Next refuses that value while generating the static
  // shell (production returned an error page and the landing went blank).
  await connection();
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);
  // Only the cookie name is read: `/app` verifies the session through the proxy
  // and the guard, so `/` never needs a Supabase round trip to route.
  const route = landingRoute(
    headerStore.get("user-agent"),
    hasSupabaseSessionCookie(cookieStore.getAll().map(({ name }) => name)),
  );
  if (route === "app") redirect("/app");

  const locale = await requestLocale();
  // The version under the download button is the one the button actually
  // serves: the same lookup as `/download/android`, cached five minutes.
  const release = await latestAndroidRelease().catch(() => null);
  const version = release?.versionName ?? null;

  if (route === "android") return <AndroidEntry locale={locale} version={version} />;
  return <AppLanding locale={locale} version={version} platform={route} />;
}
