import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The cookie notice is an async server component and the language menu needs
// the app router; the landing test only needs the platform branch.
vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { ANDROID_APP_DEEP_LINK } from "./android-app-link";
import { AppLanding } from "./app-landing";
import { SelfHostLanding } from "./self-host-landing";

function render(platform: "android" | "ios" | "desktop"): string {
  return renderToStaticMarkup(<AppLanding locale="en" platform={platform} version={null} />);
}

describe("landing platform entry", () => {
  it("keeps the Android download as the desktop hero action", () => {
    const html = render("desktop");
    const hero = html.slice(
      html.indexOf('<div class="hero-actions">'),
      html.indexOf("</div>", html.indexOf('<div class="hero-actions">')),
    );

    expect(hero).toContain("Download for Android");
    expect(hero).not.toContain("Open /app and install it");
    expect(html).not.toContain(ANDROID_APP_DEEP_LINK);
  });

  it("gives iOS the public site with no fixed app bar", () => {
    const html = render("ios");

    // A fixed bar covered the last section on an iPhone and made the public
    // site read as a store page; the install path lives in the hero instead.
    expect(html).not.toContain("ios-entry");
    expect(html).not.toContain("has-ios-entry");
    expect(html).toContain('href="/app"');
    expect(html).toContain("Open /app and install it");
    expect(html).not.toContain(ANDROID_APP_DEEP_LINK);
  });

  it("keeps the full public landing on iOS", () => {
    const html = render("ios");

    expect(html).toContain("The app for");
    expect(html).toContain("on your iPhone.");
    for (const id of ['id="modulos"', 'id="panel"', 'id="android"', 'id="iphone"', 'id="faq"']) {
      expect(html, id).toContain(id);
    }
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

  it("keeps the whole public landing on Android and offers the native app", () => {
    const html = render("android");

    // No separate screen replaces the site: Android reads the same landing and
    // installs the native app from its call to action.
    expect(html).toContain("The app for");
    expect(html).toContain("your family.");
    expect(html).toContain("Download for Android");
    expect(html).toContain(ANDROID_APP_DEEP_LINK);
    expect(html).toContain("Open the app");
    expect(html).toContain("If nothing opens, download the APK below.");
    for (const id of ['id="modulos"', 'id="panel"', 'id="android"', 'id="iphone"', 'id="faq"']) {
      expect(html, id).toContain(id);
    }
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

  it("presents Papers with only the delivered capabilities", () => {
    const html = render("desktop");

    expect(html).toContain("Three modules today: OweNo, NotNow and Papers.");
    expect(html).toContain("Every paper, and when it expires.");
    expect(html).toContain("Closed catalogue of 10 groups and 38 categories, holders and visibility");
    expect(html).toContain(
      "Optional expiry date with 60/30/7-day bands, due-soon list and renewal history",
    );
    expect(html).toContain("Opt-in alerts through Dates; reminders belong to the linked event");
    expect(html).toContain(
      "Photos and PDFs encrypted only on the Android app; panel and PWA keep metadata",
    );
    expect(html).toContain("01–06 / WHAT&#x27;S INSIDE");
    // No fake capture: the Papers card is logo plus text until real captures exist.
    expect(html).not.toContain("/showcase/papers-");
    expect(html).toContain("var(--module-cyan)");
  });

  it("lists Papers as the third included module on the self-host landing", () => {
    const html = renderToStaticMarkup(<SelfHostLanding locale="en" />);

    expect(html).toContain("01–12 / INCLUDED");
    expect(html).toContain(
      "Family papers with closed categories, holders, expiry dates, opt-in alerts and files encrypted only on Android.",
    );
    expect(html).toContain("var(--module-cyan)");
  });
});
