"use client";

import { useSyncExternalStore, useState } from "react";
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
 * Safari's install steps. Presentational on purpose: the standalone check is a
 * browser concern (`IosInstallGuide`), and the test can render the copy without
 * a DOM.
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

/**
 * The install guide for `/app`. The server cannot know the user agent or the
 * display mode, so it renders nothing there; the client reads both through
 * `useSyncExternalStore` and shows the guide only on iOS outside the installed
 * app. Safari has no `beforeinstallprompt`, so the guide is the honest way in.
 */
export function subscribeToDisplayMode(): () => void {
  // Neither the user agent nor the display mode changes during a session.
  return () => undefined;
}

function installGuideSnapshot(): boolean {
  return shouldShowInstallGuide({
    userAgent: typeof navigator === "undefined" ? null : navigator.userAgent,
    standalone: detectStandalone(),
  });
}

function installGuideServerSnapshot(): boolean {
  return false;
}

export function IosInstallGuide({ labels }: { labels: InstallGuideLabels }) {
  const visible = useSyncExternalStore(
    subscribeToDisplayMode,
    installGuideSnapshot,
    installGuideServerSnapshot,
  );
  const [dismissed, setDismissed] = useState(false);

  if (!visible || dismissed) return null;
  return <InstallGuide labels={labels} onDismiss={() => setDismissed(true)} />;
}
