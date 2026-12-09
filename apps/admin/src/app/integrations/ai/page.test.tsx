import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/cookie-notice", () => ({ CookieNotice: () => null }));
vi.mock("@/components/landing/language-menu", () => ({ LanguageMenu: () => null }));
vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "es",
}));
vi.mock("@/lib/request-origin", () => ({
  requestOrigin: async () => "https://staging.027apps.test",
}));

import AiIntegrationPage, { generateMetadata } from "./page";

describe("/integrations/ai", () => {
  it("renders the page in the language of the request, with this instance's URL", async () => {
    const html = renderToStaticMarkup(await AiIntegrationPage());

    expect(html).toContain("Integrar con IA");
    expect(html).toContain("https://staging.027apps.test/mcp");
  });

  it("publishes its own canonical URL and title", async () => {
    const metadata = await generateMetadata();

    expect(metadata.title).toContain("027Apps");
    expect(metadata.alternates?.canonical).toBe("/integrations/ai");
  });
});
