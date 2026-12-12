import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { AppLanding } from "@/components/landing/app-landing";
import { landingMetadata } from "@/lib/landing/metadata";
import { latestAndroidRelease } from "@/lib/android-release";
import { landingPlatform } from "@/lib/platform";
import { requestLocale } from "@/lib/request-locale";
import "./landing.css";

/** The language and the user agent decide the copy, so this route is not static. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return landingMetadata(locale, "app");
}

/**
 * `/` is the public website for everyone, signed in or not, on every platform:
 * Android, iPhone and desktop all read the same landing. The platform only
 * chooses the call to action (the native app, `/app` or the repository); it
 * never redirects, so a member always sees the site and opens `/app` when they
 * want the app.
 */
export default async function LandingPage() {
  // Request-time, not prerender: the release lookup keeps a five-minute cache
  // with `Date.now()`, and Next refuses that value while generating the static
  // shell (production returned an error page and the landing went blank).
  await connection();
  const headerStore = await headers();
  const platform = landingPlatform(headerStore.get("user-agent"));

  const locale = await requestLocale();
  // The version under the download button is the one the button actually
  // serves: the same lookup as `/download/android`, cached five minutes.
  const release = await latestAndroidRelease().catch(() => null);
  const version = release?.versionName ?? null;

  return <AppLanding locale={locale} version={version} platform={platform} />;
}
