import { inviteVariant } from "./invite-variant";

/** Which call to action the public landing shows. `/` never routes by platform. */
export type LandingPlatform = "android" | "ios" | "desktop";

/**
 * Platform of the visitor, for the landing's call to action only.
 *
 * `/` is the public website and serves it to everyone, signed in or not, on
 * every platform; the platform never decides a redirect. It only picks which
 * action the hero offers: Android installs the native app, iOS opens `/app` to
 * install the web client, desktop offers the Android app and the repository.
 *
 * It reuses `inviteVariant`, the platform detection the invitation page already
 * ships, so the landing and the invitation never disagree about a user agent.
 * iPadOS reports a desktop Safari user agent and stays on the desktop variant,
 * exactly as `inviteVariant` documents.
 */
export function landingPlatform(userAgent: string | null): LandingPlatform {
  return inviteVariant(userAgent);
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
