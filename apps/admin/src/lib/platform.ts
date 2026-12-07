import { inviteVariant } from "./invite-variant";

/** Where `/` sends a visitor: the app, the Android app, or the landing. */
export type LandingRoute = "android" | "app" | "ios" | "desktop";

/**
 * Entry decision for `/`. It reuses `inviteVariant`, the platform detection the
 * invitation page already ships, so the landing and the invitation never
 * disagree about a user agent.
 *
 * Android never sees the web client. iOS with a session goes straight to
 * `/app`; without one it keeps the landing (with a fixed entry), so a visitor
 * who is not a member can still read what this is. iPadOS reports a desktop
 * Safari user agent and stays on the landing, exactly as `inviteVariant`
 * documents.
 */
export function landingRoute(userAgent: string | null, hasSession: boolean): LandingRoute {
  const variant = inviteVariant(userAgent);
  if (variant === "android") return "android";
  if (variant === "ios") return hasSession ? "app" : "ios";
  return "desktop";
}

/**
 * Supabase names its session cookies `sb-<ref>-auth-token`, chunked as
 * `.0`, `.1`… `/` only needs a hint that a session exists: `/app` still
 * verifies it through the proxy and the guard, so a stale cookie costs one
 * redirect to `/login`, never access.
 */
export function hasSupabaseSessionCookie(cookieNames: readonly string[]): boolean {
  return cookieNames.some((name) => name.startsWith("sb-"));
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
