import { getDictionary } from "@027apps/i18n/dictionary.js";
import { SUPPORTED_LOCALES } from "@027apps/i18n/types.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { installGuideLabels } from "@/lib/app/install-labels";
import { InstallGuide, type InstallGuideLabels } from "./install-guide";

const LABELS: InstallGuideLabels = {
  title: "Install 027Apps",
  intro: "In Safari, open the Share menu and choose Add to Home Screen.",
  steps: [
    { title: "Share", detail: "In Safari's bottom bar." },
    { title: "Add to Home Screen", detail: "Swipe the sheet until you find it." },
    { title: "Open 027Apps from its icon", detail: "It opens from its icon, like any app." },
  ],
  dismiss: "Got it",
};

describe("iOS install guide", () => {
  it("explains Share, then Add to Home Screen, then opening the icon", () => {
    const html = renderToStaticMarkup(<InstallGuide labels={LABELS} onDismiss={() => undefined} />);

    expect(html).toContain('aria-label="Install 027Apps"');
    expect(html).toContain("In Safari, open the Share menu and choose Add to Home Screen.");
    expect(html.indexOf("Share")).toBeLessThan(html.indexOf("Add to Home Screen"));
    expect(html).toContain("It opens from its icon, like any app.");
    expect(html).toContain("Got it");
  });

  it("offers a real dismiss button", () => {
    const html = renderToStaticMarkup(<InstallGuide labels={LABELS} onDismiss={() => undefined} />);

    expect(html).toContain('type="button"');
    expect(html).toContain("app-install-guide-dismiss");
  });

  it("renders the page's own copy without promising a chrome-less window", () => {
    // Backlog entry 3: iOS 27.2 still draws a compact bar with the origin and
    // Share, so the guide only says the app opens from its icon.
    const html = renderToStaticMarkup(
      <InstallGuide labels={installGuideLabels("es")} onDismiss={() => undefined} />,
    );

    expect(html).toContain("Se abre desde su icono, como cualquier app.");
    expect(html).not.toContain("barras");
  });

  it("ships the promise in every locale", () => {
    const key = "It opens from its icon, like any app.";
    for (const locale of SUPPORTED_LOCALES) {
      if (locale === "en") continue;
      expect(getDictionary(locale)[key]).toBeTruthy();
    }
  });
});
