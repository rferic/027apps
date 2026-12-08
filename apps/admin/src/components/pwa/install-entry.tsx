"use client";

import { useState, useSyncExternalStore } from "react";
import { detectStandalone, subscribeToDisplayMode } from "@/components/app/install-guide";
import { inviteVariant } from "@/lib/invite-variant";
import {
  clearCapturedInstallPrompt,
  INSTALL_PROMPT_EVENT,
  installEntryMode,
  readCapturedInstallPrompt,
  supportsInstallPrompt,
  type BeforeInstallPromptEvent,
  type InstallEntryMode,
} from "@/lib/pwa/install";

export interface InstallEntryLabels {
  title: string;
  available: string;
  unavailable: string;
  install: string;
  dismiss: string;
}

/**
 * The entry itself, presentational so the states can be tested without a DOM:
 * `action` renders the install button, `unavailable` only the browser-menu
 * copy, `hidden` renders nothing.
 */
export function InstallEntry({
  labels,
  mode,
  busy = false,
  onInstall,
  onDismiss,
}: {
  labels: InstallEntryLabels;
  mode: InstallEntryMode;
  busy?: boolean;
  onInstall?: () => void;
  onDismiss?: () => void;
}) {
  if (mode === "hidden") return null;

  return (
    <section className="app-install-guide" aria-label={labels.title} data-pwa-install-entry={mode}>
      <h2 className="app-install-guide-title">{labels.title}</h2>
      <p className="app-install-guide-text">
        {mode === "action" ? labels.available : labels.unavailable}
      </p>
      <div className="app-install-guide-actions">
        {mode === "action" ? (
          <button
            type="button"
            className="app-install-guide-action"
            onClick={onInstall}
            disabled={busy}
          >
            {labels.install}
          </button>
        ) : null}
        <button type="button" className="app-install-guide-dismiss" onClick={onDismiss}>
          {labels.dismiss}
        </button>
      </div>
    </section>
  );
}

function subscribeToInstallPrompt(onChange: () => void): () => void {
  const notify = (): void => onChange();
  const installed = (): void => {
    clearCapturedInstallPrompt();
    onChange();
  };

  window.addEventListener(INSTALL_PROMPT_EVENT, notify);
  window.addEventListener("appinstalled", installed);
  return () => {
    window.removeEventListener(INSTALL_PROMPT_EVENT, notify);
    window.removeEventListener("appinstalled", installed);
  };
}

const serverPrompt = (): BeforeInstallPromptEvent | null => null;
const serverStandalone = (): boolean => false;
const serverHydrated = (): boolean => false;
const clientHydrated = (): boolean => true;
/** Hydration is a one-time transition, not an external subscription. */
function subscribeToHydration(): () => void {
  return () => undefined;
}

/**
 * Chrome's install surface for `/app`. Chrome only offers installation on its
 * own after an engagement heuristic, so the app carries a visible entry: it
 * shows the button while `beforeinstallprompt` is captured and the honest
 * browser-menu copy when it is not. iOS keeps its Safari guide, Android never
 * sees the web client at all, and the installed app (`standalone`) shows
 * neither.
 */
export function PwaInstallEntry({ labels }: { labels: InstallEntryLabels }) {
  const promptEvent = useSyncExternalStore(
    subscribeToInstallPrompt,
    readCapturedInstallPrompt,
    serverPrompt,
  );
  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    detectStandalone,
    serverStandalone,
  );
  // The user agent and the display mode only exist in the browser: render
  // nothing on the server and on the hydration pass, then decide.
  const hydrated = useSyncExternalStore(subscribeToHydration, clientHydrated, serverHydrated);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  const userAgent = typeof navigator === "undefined" ? null : navigator.userAgent;
  const variant = inviteVariant(userAgent);
  const mode =
    !hydrated || dismissed
      ? "hidden"
      : installEntryMode({
          standalone,
          isIos: variant === "ios",
          isAndroid: variant === "android",
          chromium: supportsInstallPrompt(userAgent),
          promptAvailable: promptEvent !== null,
        });

  const install = async (): Promise<void> => {
    if (!promptEvent) return;
    setBusy(true);
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      // A consumed or unsupported event throws; the entry hides either way.
    }
    setBusy(false);
    setDismissed(true);
  };

  return (
    <InstallEntry
      labels={labels}
      mode={mode}
      busy={busy}
      onInstall={() => {
        void install();
      }}
      onDismiss={() => setDismissed(true)}
    />
  );
}
