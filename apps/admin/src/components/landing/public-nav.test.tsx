import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { AiIntegration } from "./ai-integration";
import { AppLanding } from "./app-landing";
import { SelfHostLanding } from "./self-host-landing";

const EXPECTED_ITEMS = [
  { text: "Family app", href: "/" },
  { text: "Self-host", href: "/self-host" },
  { text: "AI integration", href: "/integrations/ai" },
];

type Link = { text: string; href: string; current: boolean };

/** The anchors inside one `<div class="links">`, in render order. */
function navLinks(html: string): Link[] {
  const block = html.match(/<div class="links">([\s\S]*?)<\/div>/)?.[1] ?? "";
  return [...block.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map(([, attrs, inner]) => ({
    href: attrs.match(/href="([^"]*)"/)?.[1] ?? "",
    current: attrs.includes('aria-current="page"'),
    text: inner.replace(/<!-- -->/g, "").trim(),
  }));
}

/** The anchors inside the site footer, in render order. */
function footerLinks(html: string): Link[] {
  const block = html.match(/<footer class="wrap footer">([\s\S]*?)<\/footer>/)?.[1] ?? "";
  return [...block.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map(([, attrs, inner]) => ({
    href: attrs.match(/href="([^"]*)"/)?.[1] ?? "",
    current: attrs.includes('aria-current="page"'),
    text: inner.replace(/<!-- -->/g, "").trim(),
  }));
}

function renderApp(): string {
  return renderToStaticMarkup(<AppLanding locale="en" platform="desktop" version={null} />);
}

function renderSelfHost(): string {
  return renderToStaticMarkup(<SelfHostLanding locale="en" />);
}

function renderAi(): string {
  return renderToStaticMarkup(<AiIntegration locale="en" mcpUrl="https://family.example.com/mcp" />);
}

const PAGES = [
  { name: "app", activeHref: "/", render: renderApp },
  { name: "selfhost", activeHref: "/self-host", render: renderSelfHost },
  { name: "ai", activeHref: "/integrations/ai", render: renderAi },
];

describe("public navigation", () => {
  it("renders the same items, texts and hrefs on the three pages", () => {
    for (const page of PAGES) {
      const links = navLinks(page.render());
      expect(links.map(({ text, href }) => ({ text, href }))).toEqual(EXPECTED_ITEMS);
    }
  });

  it("does not drop an item on any page", () => {
    for (const page of PAGES) {
      expect(navLinks(page.render())).toHaveLength(EXPECTED_ITEMS.length);
    }
  });

  it("marks the item of the current route with aria-current=page", () => {
    for (const page of PAGES) {
      const current = navLinks(page.render()).filter((link) => link.current);
      expect(current).toHaveLength(1);
      expect(current[0]?.href).toBe(page.activeHref);
    }
  });

  it("renders the same footer links on the three pages", () => {
    const footers = PAGES.map((page) => footerLinks(page.render()));
    for (const links of footers) expect(links).toEqual(footers[0]);
    expect(footers[0]?.map(({ href }) => href)).toEqual([
      "https://github.com/rferic/027apps",
      "/",
      "/self-host",
      "/integrations/ai",
      "/panel",
      "/cookies",
    ]);
  });
});
