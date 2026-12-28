import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateManifest } from "@027apps/core/modules/manifest.js";

const mocks = vi.hoisted(() => ({
  loadPanelIdentity: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  getInfra: vi.fn(),
  moduleMcpAccessForCaller: vi.fn(),
  loadModuleManifest: vi.fn(),
}));

vi.mock("@/lib/panel-guard", () => ({ loadPanelIdentity: mocks.loadPanelIdentity }));
vi.mock("@/lib/panel-i18n", async () => {
  const { getDictionary } = await import("@027apps/i18n/dictionary.js");
  return { loadPanelMessages: async () => getDictionary("es") };
});
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "es" }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/api/door", () => ({ getInfra: mocks.getInfra }));
vi.mock("@/lib/module-manifests", () => ({ loadModuleManifest: mocks.loadModuleManifest }));
vi.mock("@027apps/core/modules/service.js", () => ({
  moduleMcpAccessForCaller: mocks.moduleMcpAccessForCaller,
}));
vi.mock("./actions", () => ({ consentAction: async () => {} }));

import ConsentPage from "./page";

/** The sentence a package declares in English, the one a Spanish UI must not show. */
const ENGLISH_SENTENCE = "Shared expenses between friends and family.";

function fixtureManifest(key: string) {
  return validateManifest({
    key,
    name: "PackageName",
    branding: { description: "A demo module.", icon: "assets/icon.svg", color: "teal" },
    version: "1.0.0",
    contract: 1,
    is_public: true,
    i18n: ["en", "es"],
    mcp: { description: ENGLISH_SENTENCE, questions: ["Who owes whom?"] },
    docs: { readme: "README.md" },
  });
}

/** The instance's per-language renames, as `module_registry` stores them. */
const RENAMES: Record<string, string> = {
  todo: "Tareas",
  "owe-no": "Gastos",
  finances: "Finanzas",
  dates: "Fechas",
  papers: "Papeles",
  routines: "Routines",
};

beforeEach(() => {
  mocks.loadPanelIdentity.mockReset();
  mocks.createSupabaseServerClient.mockReset();
  mocks.getInfra.mockReset();
  mocks.moduleMcpAccessForCaller.mockReset();
  mocks.loadModuleManifest.mockReset();

  mocks.loadPanelIdentity.mockResolvedValue({
    kind: "user",
    user: {
      id: "user-1",
      email: "owner@family.example",
      displayName: "Owner",
      role: "super_admin",
      locale: "es",
      theme: "system",
    },
  });
  mocks.createSupabaseServerClient.mockResolvedValue({
    auth: {
      oauth: {
        getAuthorizationDetails: async () => ({
          data: {
            client: { id: "client-1", name: "OpenCode" },
            redirect_uri: "https://client.example/callback",
            scope: "openid email profile",
          },
        }),
      },
    },
  });
  mocks.getInfra.mockResolvedValue({
    settingsDeps: {
      db: {
        query: async () => ({
          rows: Object.entries(RENAMES).map(([key, es]) => ({ key, public_names: { es } })),
        }),
      },
    },
  });
  mocks.moduleMcpAccessForCaller.mockResolvedValue({
    mcp_exposed: "read_write",
    scopes: [],
    mcp_tools_optional_enabled: [],
  });
  mocks.loadModuleManifest.mockImplementation(async (key: string) => fixtureManifest(key));
});

describe("/oauth/consent in a language other than English", () => {
  it("renders the instance's localized module names", async () => {
    const html = renderToStaticMarkup(
      await ConsentPage({
        searchParams: Promise.resolve({ authorization_id: "uebkycmori5udc66lmyam7yfnltzsodm" }),
      }),
    );

    expect(html).toContain("Gastos");
    expect(html).toContain("Tareas");
    expect(html).toContain("Finanzas");
    expect(html).not.toContain("PackageName");
  });

  it("never renders the manifest's English description", async () => {
    const html = renderToStaticMarkup(
      await ConsentPage({
        searchParams: Promise.resolve({ authorization_id: "uebkycmori5udc66lmyam7yfnltzsodm" }),
      }),
    );

    expect(html).not.toContain(ENGLISH_SENTENCE);
    expect(html).not.toContain("Shared expenses");
    // The screen is still the module grant, in Spanish.
    expect(html).toContain("Leer");
    expect(html).toContain('value="owe-no:read"');
  });
});
