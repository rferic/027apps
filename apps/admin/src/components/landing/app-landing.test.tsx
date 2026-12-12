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
    expect(html).toContain("027Apps on your iPhone");
  });

  it("makes the install path the hero action on iOS, not the Android download", () => {
    const html = render("ios");
    const hero = html.slice(
      html.indexOf('<div class="hero-actions">'),
      html.indexOf("</div>", html.indexOf('<div class="hero-actions">')),
    );

    expect(hero).toContain('href="/app"');
    expect(hero).toContain("Open /app and install it");
    expect(hero).not.toContain("Download for Android");
    // Installing from `/` would add a shortcut to the landing, not the app.
    expect(html).toContain("Installing from this page only adds a shortcut to the site, not the app.");
  });

  it("keeps the Android download as the desktop hero action", () => {
    const html = render("desktop");
    const hero = html.slice(
      html.indexOf('<div class="hero-actions">'),
      html.indexOf("</div>", html.indexOf('<div class="hero-actions">')),
    );

    expect(hero).toContain("Download for Android");
    expect(hero).not.toContain("Open /app and install it");
  });

  it("tells the FAQ where the iPhone install happens", () => {
    const html = render("ios");

    expect(html).toContain(
      "On iPhone, open /app in Safari, choose Share and then Add to Home Screen",
    );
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
