import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPanelIdentity: vi.fn(),
  loadPanelMessages: vi.fn(),
  requestLocale: vi.fn(),
}));

vi.mock("@/lib/panel-guard", () => ({ loadPanelIdentity: mocks.loadPanelIdentity }));
vi.mock("@/lib/panel-i18n", () => ({ loadPanelMessages: mocks.loadPanelMessages }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: mocks.requestLocale }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("./actions", () => ({ consentAction: async () => {} }));

import ConsentPage from "./page";

const AUTHORIZATION_ID = "uebkycmori5udc66lmyam7yfnltzsodm";
const SEARCH_PARAMS = Promise.resolve({ authorization_id: AUTHORIZATION_ID });

beforeEach(() => {
  mocks.loadPanelIdentity.mockReset();
  mocks.loadPanelMessages.mockReset();
  mocks.requestLocale.mockReset();
  mocks.loadPanelMessages.mockResolvedValue({});
  mocks.requestLocale.mockResolvedValue("en");
});

describe("/oauth/consent without a usable session", () => {
  it("renders the sign-in call to action for an anonymous visitor instead of redirecting", async () => {
    mocks.loadPanelIdentity.mockResolvedValue({ kind: "anonymous" });

    // No NEXT_REDIRECT is thrown: the page answers HTML, which is what a build
    // that streams the shell needs. The proxy already answers the real 307.
    const html = renderToStaticMarkup(await ConsentPage({ searchParams: SEARCH_PARAMS }));

    expect(html).toContain("Sign in and approve.");
    expect(html).toContain("Sign in to 027apps in the browser and approve what it asks for.");
    // The link returns to the same authorization, not to a bare /login.
    expect(html).toContain(
      'href="/login?redirect=%2Foauth%2Fconsent%3Fauthorization_id%3Duebkycmori5udc66lmyam7yfnltzsodm"',
    );
  });

  it("offers the way out when the session has no usable profile", async () => {
    mocks.loadPanelIdentity.mockResolvedValue({ kind: "unusable" });

    const html = renderToStaticMarkup(await ConsentPage({ searchParams: SEARCH_PARAMS }));

    expect(html).toContain("Your access has been revoked. Ask an administrator.");
    expect(html).toContain('href="/logout?reason=access_revoked"');
  });
});
