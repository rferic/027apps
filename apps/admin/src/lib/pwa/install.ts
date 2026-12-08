/**
 * The in-app install entry for the web client.
 *
 * Chrome (desktop) fires `beforeinstallprompt` once the page meets its
 * installability criteria. The event must be captured as early as possible:
 * `installPromptCaptureScript()` runs in the first HTML the `/app` layout
 * streams, defers the browser's own prompt and leaves the event on `window`
 * for the React entry, which re-renders when a later event arrives.
 *
 * The entry never appears on iOS (Safari has no such event and the existing
 * Safari guide owns that surface), never on Android (the native app owns that
 * platform, `/app` redirects there, and Chrome's prompt must not offer the web
 * client) and never inside the installed app.
 */
export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: readonly string[];
  readonly userChoice?: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

/** Global that keeps the deferred event between the inline script and React. */
export const INSTALL_PROMPT_GLOBAL = "__027appsInstallPrompt";

/** Same-page event dispatched when the deferred prompt arrives or is cleared. */
export const INSTALL_PROMPT_EVENT = "027apps:installprompt";

/** What the entry renders: nothing, an install button, or the fallback copy. */
export type InstallEntryMode = "action" | "hidden" | "unavailable";

/**
 * The first script the `/app` layout renders. `preventDefault()` keeps the
 * event usable by our button instead of letting Chrome consume it, and the
 * custom event lets an already hydrated entry pick it up.
 */
export function installPromptCaptureScript(): string {
  const global = JSON.stringify(INSTALL_PROMPT_GLOBAL);
  const event = JSON.stringify(INSTALL_PROMPT_EVENT);
  return `window[${global}] = null;
addEventListener("beforeinstallprompt", function (beforeInstallPrompt) {
  beforeInstallPrompt.preventDefault();
  window[${global}] = beforeInstallPrompt;
  dispatchEvent(new Event(${event}));
});`;
}

function isBeforeInstallPromptEvent(value: unknown): value is BeforeInstallPromptEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { prompt?: unknown }).prompt === "function"
  );
}

/** The deferred event, or null when the browser has not offered one. */
export function readCapturedInstallPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === "undefined") return null;
  const value = (window as unknown as Record<string, unknown>)[INSTALL_PROMPT_GLOBAL];
  return isBeforeInstallPromptEvent(value) ? value : null;
}

/** Drops the captured event once it was used or the app got installed. */
export function clearCapturedInstallPrompt(): void {
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, unknown>)[INSTALL_PROMPT_GLOBAL] = null;
}

/**
 * Whether this browser can install the app from its own UI. Chromium engines
 * fire `beforeinstallprompt`; iOS Safari and the Android WebView of an in-app
 * browser never will, so the fallback copy would be a lie there.
 */
export function supportsInstallPrompt(userAgent: string | null): boolean {
  if (!userAgent) return false;
  if (/;(?: )?wv[);]/.test(userAgent)) return false;
  return /Chrom(e|ium)\//i.test(userAgent);
}

/**
 * `hidden` inside the installed app, on iOS and on Android; `action` when the
 * deferred prompt exists; `unavailable` on a Chromium browser that has not (yet)
 * fired it, where the browser menu is still the honest way in.
 *
 * Android is hidden because the native app owns that platform: `/app` answers
 * with a redirect to the app's entry, so the web client is never offered there
 * and an install button would contradict it.
 */
export function installEntryMode(input: {
  standalone: boolean;
  isIos: boolean;
  isAndroid: boolean;
  chromium: boolean;
  promptAvailable: boolean;
}): InstallEntryMode {
  if (input.standalone || input.isIos || input.isAndroid || !input.chromium) return "hidden";
  return input.promptAvailable ? "action" : "unavailable";
}
