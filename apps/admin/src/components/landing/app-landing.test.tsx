import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The cookie notice is an async server component and the language menu needs
// the app router; the landing test only needs the platform branch.
vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { AppLanding } from "./app-landing";

function render(platform: "ios" | "desktop"): string {
  return renderToStaticMarkup(<AppLanding locale="en" platform={platform} version={null} />);
}

describe("landing platform entry", () => {
  it("leaves the desktop landing without the iOS entry", () => {
    const html = render("desktop");

    expect(html).not.toContain("ios-entry");
    expect(html).not.toContain("has-ios-entry");
  });

  it("gives iOS a fixed entry to the installable app", () => {
    const html = render("ios");

    expect(html).toContain("has-ios-entry");
    expect(html).toContain('class="ios-entry"');
    expect(html).toContain('href="/app"');
    expect(html).toContain("Open the app");
  });

  it("keeps the landing content under the entry", () => {
    const html = render("ios");

    expect(html).toContain("The app for");
    expect(html).toContain("Download for Android");
  });

  it("links the home to the AI integration page", () => {
    const html = render("desktop");

    expect(html).toContain('href="/integrations/ai"');
    expect(html).toContain("AI integration");
    expect(html).toContain(
      "Connect Claude, ChatGPT, Gemini, OpenCode or Cursor to your instance with OAuth, no keys.",
    );
    expect(html).toContain("Connect an assistant →");
  });
});
