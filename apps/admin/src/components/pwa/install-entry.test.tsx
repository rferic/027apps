import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallEntry, type InstallEntryLabels } from "./install-entry";

const LABELS: InstallEntryLabels = {
  title: "Install 027Apps",
  available: "Add 027Apps to your Home screen and open it without the browser.",
  unavailable:
    "Your browser does not offer installing this app right now. Open its menu and choose Install app or Add to Home screen.",
  install: "Install app",
  dismiss: "Got it",
};

describe("install entry", () => {
  it("shows the install button when the browser offered the prompt", () => {
    const html = renderToStaticMarkup(
      <InstallEntry labels={LABELS} mode="action" onInstall={() => undefined} />,
    );

    expect(html).toContain('data-pwa-install-entry="action"');
    expect(html).toContain("Install app");
    expect(html).toContain(LABELS.available);
    expect(html).not.toContain(LABELS.unavailable);
  });

  it("explains the browser menu when no prompt is available", () => {
    const html = renderToStaticMarkup(
      <InstallEntry labels={LABELS} mode="unavailable" onDismiss={() => undefined} />,
    );

    expect(html).toContain('data-pwa-install-entry="unavailable"');
    expect(html).toContain(LABELS.unavailable);
    expect(html).not.toContain('class="app-install-guide-action"');
    expect(html).toContain("Got it");
  });

  it("renders nothing inside the installed app or on iOS", () => {
    expect(renderToStaticMarkup(<InstallEntry labels={LABELS} mode="hidden" />)).toBe("");
  });

  it("disables the button while the native prompt is open", () => {
    const html = renderToStaticMarkup(
      <InstallEntry labels={LABELS} mode="action" busy onInstall={() => undefined} />,
    );

    expect(html).toContain("disabled");
  });
});
