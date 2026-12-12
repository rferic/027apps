"use client";

import { useSyncExternalStore } from "react";
import { isStandalone, shouldShowInstallGuide } from "@/lib/platform";

export interface InstallGuideStep {
  title: string;
  detail: string;
}

export interface InstallGuideLabels {
  title: string;
  intro: string;
  steps: readonly InstallGuideStep[];
  dismiss: string;
}

/**
 * Presentational on purpose: the standalone check is a browser concern
 * (`IosInstallGuide`), and the test can render the copy without a DOM.
 */
export function InstallGuide({
  labels,
  onDismiss,
}: {
  labels: InstallGuideLabels;
  onDismiss: () => void;
}) {
  return (
    <section className="app-install-guide" aria-label={labels.title}>
      <h2 className="app-install-guide-title">{labels.title}</h2>
      <p className="app-install-guide-text">{labels.intro}</p>
      <ol className="app-install-guide-steps">
        {labels.steps.map((step, index) => (
          <li className="app-install-guide-step" key={`${index}-${step.title}`}>
            <span className="app-install-guide-number" aria-hidden="true">
              {index + 1}
            </span>
            <span className="app-install-guide-step-text">
              <span className="app-install-guide-step-title">{step.title}</span>
              <span className="app-install-guide-step-detail">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <button type="button" className="app-install-guide-dismiss" onClick={onDismiss}>
        {labels.dismiss}
      </button>
    </section>
  );
}

/** Where the dismissal lives: one flag, so every surface forgets it together. */
const INSTALL_GUIDE_STORAGE_KEY = "027apps.install-guide.dismissed";

/** The part of `Storage` the guide touches. */
type DismissStorage = Pick<Storage, "getItem" | "setItem">;

/** Whether the visitor already said "Got it", read from the stored flag. */
export function readInstallDismissed(storage: DismissStorage): boolean {
  try {
    return storage.getItem(INSTALL_GUIDE_STORAGE_KEY) === "1";
  } catch {
    // Private mode or a blocked storage: no dismissal beats a crash.
    return false;
  }
}

/** Persists the dismissal so the guide does not return on the next full load. */
export function dismissInstallGuide(storage: DismissStorage): void {
  try {
    storage.setItem(INSTALL_GUIDE_STORAGE_KEY, "1");
  } catch {
    // The session keeps it hidden even when the browser refuses to remember.
  }
}

/**
 * The guide is for iPhone Safari only, and only outside the installed app:
 * once dismissed it stays gone, however the page was loaded.
 */
export function installGuideVisible(input: {
  userAgent: string | null;
  standalone: boolean;
  dismissed: boolean;
}): boolean {
  if (input.dismissed) return false;
  return shouldShowInstallGuide({ userAgent: input.userAgent, standalone: input.standalone });
}

/**
 * The login form is not the place for the whole guide: offer it only to the
 * visitor the app area just bounced out, which is the install journey.
 */
export function installHintUseful(redirect: string | null | undefined): boolean {
  return (
    typeof redirect === "string" &&
    (redirect === "/app" || redirect.startsWith("/app/") || redirect.startsWith("/app?"))
  );
}

/** Whether the page is running as the installed app, read in the browser. */
export function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const displayMode =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(display-mode: standalone)").matches
      : false;
  const navigatorStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone;
  return isStandalone({ displayModeStandalone: displayMode, navigatorStandalone });
}

function browserStorage(): DismissStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// One module-level store: the guide lives in the public shell and the login
// form, and dismissing it in one place must hide it in the other without a
// reload. `storage` events only reach other tabs, so the listeners cover this one.
const listeners = new Set<() => void>();

export function subscribeToInstallGuide(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function installGuideSnapshot(): boolean {
  const storage = browserStorage();
  return installGuideVisible({
    userAgent: typeof navigator === "undefined" ? null : navigator.userAgent,
    standalone: detectStandalone(),
    dismissed: storage ? readInstallDismissed(storage) : false,
  });
}

function installGuideServerSnapshot(): boolean {
  return false;
}

function dismissInBrowser(): void {
  const storage = browserStorage();
  if (storage) dismissInstallGuide(storage);
  for (const listener of listeners) listener();
}

/**
 * The install guide for `/app`. The server cannot know the user agent or the
 * display mode, so it renders nothing there; the client reads both through
 * `useSyncExternalStore` and shows the guide only on iOS outside the installed
 * app. Safari has no `beforeinstallprompt`, so the guide is the honest way in.
 */
export function IosInstallGuide({ labels }: { labels: InstallGuideLabels }) {
  const visible = useInstallGuideVisible();

  if (!visible) return null;
  return <InstallGuide labels={labels} onDismiss={dismissInBrowser} />;
}

/** What the login form shows: the same decision, two lines, panel styling. */
export interface InstallHintLabels {
  title: string;
  intro: string;
  dismiss: string;
}

/** One store for every surface, so a dismissal anywhere hides the rest. */
export function useInstallGuideVisible(): boolean {
  return useSyncExternalStore(
    subscribeToInstallGuide,
    installGuideSnapshot,
    installGuideServerSnapshot,
  );
}

/** The compact hint for `/login` on its way back to `/app`. */
export function IosInstallHint({ labels }: { labels: InstallHintLabels }) {
  const visible = useInstallGuideVisible();

  if (!visible) return null;
  return (
    <aside
      className="mt-3 rounded-card border border-border bg-surface p-3"
      aria-label={labels.title}
    >
      <p className="text-sm font-semibold">{labels.title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{labels.intro}</p>
      <button
        type="button"
        onClick={dismissInBrowser}
        className="mt-2 text-xs font-semibold text-accent hover:underline"
      >
        {labels.dismiss}
      </button>
    </aside>
  );
}
