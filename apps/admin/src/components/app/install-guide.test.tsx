import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallGuide, type InstallGuideLabels } from "./install-guide";

const LABELS: InstallGuideLabels = {
  title: "Install 027Apps",
  intro: "In Safari, open the Share menu and choose Add to Home Screen.",
  steps: [
    { title: "Share", detail: "In Safari's bottom bar." },
    { title: "Add to Home Screen", detail: "Swipe the sheet until you find it." },
    { title: "Open 027Apps from its icon", detail: "It opens without Safari's bars." },
  ],
  dismiss: "Got it",
};

describe("iOS install guide", () => {
  it("explains Share, then Add to Home Screen, then opening the icon", () => {
    const html = renderToStaticMarkup(<InstallGuide labels={LABELS} onDismiss={() => undefined} />);

    expect(html).toContain('aria-label="Install 027Apps"');
    expect(html).toContain("In Safari, open the Share menu and choose Add to Home Screen.");
    expect(html.indexOf("Share")).toBeLessThan(html.indexOf("Add to Home Screen"));
    expect(html).toContain("It opens without Safari&#x27;s bars.");
    expect(html).toContain("Got it");
  });

  it("offers a real dismiss button", () => {
    const html = renderToStaticMarkup(<InstallGuide labels={LABELS} onDismiss={() => undefined} />);

    expect(html).toContain('type="button"');
    expect(html).toContain("app-install-guide-dismiss");
  });
});
