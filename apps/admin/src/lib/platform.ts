import { inviteVariant } from "./invite-variant";

/** Where `/` sends a visitor: the Android app, the iOS landing, or the desktop one. */
export type LandingRoute = "android" | "ios" | "desktop";

/**
 * Entry decision for `/`, chosen by the user agent only. `/` is the public
 * website and serves it to everyone, signed in or not: a member who wants the
 * web client opens it from the hero or the nav, never through an implicit
 * redirect. Android is the one exception: it has the native app, so `/` is its
 * deep link and APK page.
 *
 * It reuses `inviteVariant`, the platform detection the invitation page already
 * ships, so the landing and the invitation never disagree about a user agent.
 * iPadOS reports a desktop Safari user agent and stays on the landing, exactly
 * as `inviteVariant` documents.
 */
export function landingRoute(userAgent: string | null): LandingRoute {
  const variant = inviteVariant(userAgent);
  if (variant === "android") return "android";
  if (variant === "ios") return "ios";
  return "desktop";
}

/**
 * Whether the page runs as the installed app. `display-mode: standalone`
 * covers Android and modern iOS; `navigator.standalone` covers older iOS
 * Safari, which does not report the media query.
 */
export function isStandalone(input: {
  displayModeStandalone: boolean;
  navigatorStandalone?: boolean | null;
}): boolean {
  return input.displayModeStandalone || input.navigatorStandalone === true;
}

/**
 * The Safari install guide only makes sense on iOS, and never inside the
 * installed app. Safari has no `beforeinstallprompt`; the guide is the only
 * honest way to explain Share → Add to Home Screen.
 */
export function shouldShowInstallGuide(input: {
  userAgent: string | null;
  standalone: boolean;
}): boolean {
  return inviteVariant(input.userAgent) === "ios" && !input.standalone;
}
