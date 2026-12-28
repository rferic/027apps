import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The cookie notice is an async server component and the language menu needs
// the app router; the landing test only needs the platform branch.
vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { ANDROID_APP_DEEP_LINK } from "./android-app-link";
import { AppLanding } from "./app-landing";
import { SelfHostLanding } from "./self-host-landing";
import { landingModules } from "@/lib/landing-content";
import { translator } from "@/lib/landing/i18n";
import type { Locale } from "@027apps/i18n/types.js";

function render(platform: "android" | "ios" | "desktop"): string {
  return renderToStaticMarkup(<AppLanding locale="en" platform={platform} version={null} />);
}

/** React's text-node escaping, so translated copy matches the rendered HTML. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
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

  it("presents Finances with real captures and the capabilities that are delivered", () => {
    const html = render("desktop");

    expect(html).toContain("Five modules today: OweNo, NotNow, Finances, Dates and Papers, plus Routines in development. Categories, members and module management are core.");
    expect(html).toContain("Know where the money goes.");
    expect(html).toContain(
      "Shared groups and bank accounts, AI-read CSV, XLSX and PDF statements, and a two-step review kept in memory until you confirm. Nothing from the statement is stored.",
    );
    expect(html).toContain("AI interprets CSV, XLSX and PDF statements, with a deterministic parser fallback");
    expect(html).toContain("Two-step in-memory review with statement check, duplicate hiding and explicit confirmation");
    expect(html).toContain("Automatic categories and attributes with confidence, learned rules and variable concepts");
    expect(html).toContain(
      "Reports by category share, 12-month evolution, envelopes, CSV export and monthly budgets with 80 % and 100 % warnings",
    );
    expect(html).toContain("Bulk reclassification, group data reset, panel, Android app, PWA and read-only MCP tools");
    for (const file of [
      "finances-budgets-light.png",
      "finances-budgets-dark.png",
      "finances-report-light.png",
      "finances-report-dark.png",
      "finances-movements-light.png",
      "finances-movements-dark.png",
      "finances-bank-accounts-light.png",
      "finances-bank-accounts-dark.png",
    ]) {
      expect(html).toContain(`/showcase/${file}`);
    }
    expect(html).toContain('id="hero-tab-finances"');
    expect(html).toContain("Monthly budgets");
    expect(html).toContain("var(--module-graphite)");
    expect(html).not.toMatch(/bank sync|direct bank/i);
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

  it("presents Dates with only the delivered capabilities and its real captures", () => {
    const html = render("desktop");

    expect(html).toContain("Five modules today: OweNo, NotNow, Finances, Dates and Papers, plus Routines in development. Categories, members and module management are core.");
    expect(html).toContain("Never forget a family date.");
    expect(html).toContain("All-day, timed or ranged events with optional yearly recurrence");
    expect(html).toContain("Push reminders hours or days before, once per reminder");
    expect(html).toContain(
      "Any audience member edits, deletes and leaves; the creator manages participants",
    );
    expect(html).toContain("Panel, PWA, Android app, dashboard widgets and MCP tools");
    for (const file of [
      "dates-upcoming-light.png",
      "dates-upcoming-dark.png",
      "dates-calendar-light.png",
      "dates-calendar-dark.png",
      "dates-january-light.png",
      "dates-january-dark.png",
      "dates-detail-light.png",
      "dates-detail-dark.png",
    ]) {
      expect(html).toContain(`/showcase/${file}`);
    }
    expect(html).toContain('id="hero-tab-dates"');
    expect(html).toContain("Birthdays, anniversaries and push reminders.");
    expect(html).toContain("Linked events");
    expect(html).toContain("Event details");
    expect(html).toContain("var(--module-fuchsia)");
    // The landing names Papers, never the old Documents key.
    expect(html).not.toContain("Documents");
  });

  it("lists Dates as the third included module on the self-host landing", () => {
    const html = renderToStaticMarkup(<SelfHostLanding locale="en" />);

    expect(html).toContain("01–15 / INCLUDED");
    expect(html).toContain("Birthdays, anniversaries and events with push reminders and shared access.");
  });

  it("presents Papers with only the delivered capabilities and its real captures", () => {
    const html = render("desktop");

    expect(html).toContain("Five modules today: OweNo, NotNow, Finances, Dates and Papers, plus Routines in development. Categories, members and module management are core.");
    expect(html).toContain("Every paper, and when it expires.");
    expect(html).toContain("Closed catalogue of 10 groups and 39 categories and owner-only access");
    expect(html).toContain(
      "Optional expiry date with 60/30/7-day bands, due-soon list and renewal history",
    );
    expect(html).toContain("Opt-in alerts through Dates; reminders belong to the linked event");
    expect(html).toContain(
      "Photos and PDFs encrypted only on the Android app; panel and PWA keep metadata",
    );
    expect(html).toContain("01–07 / WHAT&#x27;S INSIDE");
    for (const file of [
      "papers-list-light.png",
      "papers-list-dark.png",
      "papers-categories-light.png",
      "papers-categories-dark.png",
      "papers-detail-light.png",
      "papers-detail-dark.png",
      "papers-expiry-light.png",
      "papers-expiry-dark.png",
      "papers-qr-light.png",
      "papers-qr-dark.png",
    ]) {
      expect(html).toContain(`/showcase/${file}`);
    }
    expect(html).toContain('id="hero-tab-papers"');
    expect(html).toContain("By category");
    expect(html).toContain("Renewal history");
    expect(html).toContain("Expiry and alerts");
    expect(html).toContain("Encrypted QR");
    expect(html).toContain("var(--module-cyan)");
  });

  it("drops the Categories and Modules hero tabs and folds both into Members", () => {
    const html = render("desktop");

    // The initial switch lists the five modules in order, then Members.
    for (const id of [
      "hero-tab-overview",
      "hero-tab-owe-no",
      "hero-tab-notnow",
      "hero-tab-finances",
      "hero-tab-dates",
      "hero-tab-papers",
      "hero-tab-members",
    ]) {
      expect(html, id).toContain(`id="${id}"`);
    }
    expect(html.match(/role="tab"/g)).toHaveLength(7);
    expect(html).not.toContain('id="hero-tab-categories"');
    expect(html).not.toContain('id="hero-tab-modules"');
    // Routines is in development with no captures, so it has no hero tab.
    expect(html).not.toContain('id="hero-tab-routines"');
    // The old standalone capture rows are gone; the admin-people capture stays.
    expect(html).not.toContain("admin-categories-");
    expect(html).not.toContain("admin-modules-");
    expect(html).toContain("admin-people-light.png");
    expect(html).toContain("Categories with their own members and permissions");
    expect(html).toContain("Modules on and off, with only active ones in the app");
  });

  it("lists Papers as an included module on the self-host landing", () => {
    const html = renderToStaticMarkup(<SelfHostLanding locale="en" />);

    expect(html).toContain("01–15 / INCLUDED");
    expect(html).toContain(
      "Personal papers with closed categories, expiry dates, opt-in alerts and files encrypted only on Android.",
    );
    expect(html).toContain("var(--module-cyan)");
  });

  it("presents Routines in development with its amber logo and no captures", () => {
    const html = render("desktop");

    expect(html).toContain("Several times a day, marked together.");
    expect(html).toContain(
      "Medication, baby care or household chores with several daily times and weekdays, shared marking and history. The Android app sounds an alarm; the web app only sends a push notification.",
    );
    expect(html).toContain("Several daily times and weekdays, with start date and optional end date");
    expect(html).toContain("Done or not done for everyone, with personal snooze and dismiss");
    expect(html).toContain("History with audited corrections and who marked each take");
    expect(html).toContain("Android alarm; best-effort push on the web app");
    expect(html).toContain("Panel, PWA, Android app, dashboard widgets and MCP tools");
    expect(html).toContain("var(--module-amber)");
    expect(html).toContain("In development");
    expect(html).not.toContain("/showcase/routines");
    expect(html).not.toContain('id="hero-tab-routines"');
  });

  it("renders every module ficha from landing content in all nine languages", () => {
    const locales: Locale[] = ["en", "es", "ca", "gl", "eu", "pt", "fr", "it", "de"];

    for (const locale of locales) {
      const content = landingModules(translator(locale));
      const appHtml = renderToStaticMarkup(
        <AppLanding locale={locale} platform="desktop" version={null} />,
      );
      const selfHostHtml = renderToStaticMarkup(<SelfHostLanding locale={locale} />);

      for (const card of content) {
        expect(appHtml, `${locale}: ${card.key} tagline`).toContain(escapeHtml(card.tagline));
        expect(appHtml, `${locale}: ${card.key} description`).toContain(
          escapeHtml(card.description),
        );
        for (const feature of card.features) {
          expect(appHtml, `${locale}: ${card.key} feature`).toContain(escapeHtml(feature));
        }
        expect(selfHostHtml, `${locale}: ${card.key} summary`).toContain(
          escapeHtml(card.selfHost),
        );
        if (card.status === "available") {
          expect(appHtml, `${locale}: ${card.key} hero tab`).toContain(
            `id="hero-tab-${card.heroTabId}"`,
          );
        } else {
          expect(appHtml, `${locale}: ${card.key} no hero tab`).not.toContain(
            `id="hero-tab-${card.heroTabId}"`,
          );
        }
      }
    }
  });
});
