import { getDictionary } from "@027apps/i18n/dictionary.js";
import { SUPPORTED_LOCALES } from "@027apps/i18n/types.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { installGuideLabels } from "@/lib/app/install-labels";
import {
  InstallGuide,
  dismissInstallGuide,
  installGuideVisible,
  installHintUseful,
  readInstallDismissed,
  type InstallGuideLabels,
} from "./install-guide";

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

/** A tiny `Storage` stand-in: the guide only reads and writes one flag. */
function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15";

describe("install guide visibility", () => {
  it("appears on iOS outside the installed app", () => {
    expect(installGuideVisible({ userAgent: IPHONE, standalone: false, dismissed: false })).toBe(
      true,
    );
  });

  it("hides inside the installed app and on other platforms", () => {
    expect(installGuideVisible({ userAgent: IPHONE, standalone: true, dismissed: false })).toBe(
      false,
    );
    expect(installGuideVisible({ userAgent: MAC, standalone: false, dismissed: false })).toBe(
      false,
    );
  });

  it("stays hidden after a dismissal, on this load and the next", () => {
    const storage = memoryStorage();

    expect(readInstallDismissed(storage)).toBe(false);
    dismissInstallGuide(storage);

    expect(readInstallDismissed(storage)).toBe(true);
    expect(
      installGuideVisible({
        userAgent: IPHONE,
        standalone: false,
        dismissed: readInstallDismissed(storage),
      }),
    ).toBe(false);
  });

  it("treats a storage the browser refuses as not dismissed", () => {
    const storage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };

    expect(readInstallDismissed(storage)).toBe(false);
    expect(() => dismissInstallGuide(storage)).not.toThrow();
  });

  it("offers the login hint only to the visitor the app area bounced out", () => {
    expect(installHintUseful("/app")).toBe(true);
    expect(installHintUseful("/app/owe-no?new=expense")).toBe(true);
    expect(installHintUseful("/panel")).toBe(false);
    expect(installHintUseful("/oauth/consent?authorization_id=abc")).toBe(false);
    expect(installHintUseful(null)).toBe(false);
  });
});
