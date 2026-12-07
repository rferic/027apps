import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ANDROID_APP_DEEP_LINK, AndroidEntry } from "./android-entry";

function render(version: string | null = "0.16.9"): string {
  return renderToStaticMarkup(<AndroidEntry locale="en" version={version} />);
}

describe("Android entry", () => {
  it("opens the app with the exact URL the app manifest declares", () => {
    const html = render();

    // The app registers hosts, not a bare scheme: `zero27apps://open` is the
    // contract with AndroidManifest.xml, and `zero27apps://` opens nothing.
    expect(ANDROID_APP_DEEP_LINK).toBe("zero27apps://open");
    expect(html).toContain(`href="${ANDROID_APP_DEEP_LINK}"`);
    expect(html).toContain("Open the app");
  });

  it("offers the existing APK download with the version it serves", () => {
    const html = render();

    expect(html).toContain('href="/download/android"');
    expect(html).toContain("Download for Android");
    expect(html).toContain("0.16.9");
  });

  it("never links to the web client", () => {
    const html = render();

    expect(html).not.toContain('href="/app');
    expect(html).not.toContain('href="https://');
  });

  it("keeps the download visible when the intent opens nothing", () => {
    const html = render();

    expect(html).toContain(`href="${ANDROID_APP_DEEP_LINK}"`);
    expect(html).toContain('href="/download/android"');
    expect(html).toContain("If nothing opens, download the APK below.");
  });
});
