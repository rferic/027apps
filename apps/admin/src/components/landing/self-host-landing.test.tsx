import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The cookie notice is an async server component and the language menu needs
// the app router; the landing test only needs the module catalogue card.
vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));

import { SelfHostLanding } from "./self-host-landing";

describe("self-host landing module cards", () => {
  it("includes Finances with its delivered summary and graphite mark", () => {
    const html = renderToStaticMarkup(<SelfHostLanding locale="en" />);

    expect(html).toContain("01–14 / INCLUDED");
    expect(html).toContain("Finances");
    expect(html).toContain("Shared groups, AI-read statements, rules, reports and monthly budgets.");
    expect(html).toContain("var(--module-graphite)");
  });
});
