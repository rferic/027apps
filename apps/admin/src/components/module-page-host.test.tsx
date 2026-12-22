import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadModuleDetailMock = vi.fn();
const loadModuleManifestMock = vi.fn();
const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

const redirectMock = vi.fn((_href: string) => {
  throw new Error("NEXT_REDIRECT");
});

vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
  redirect: (href: string) => redirectMock(href),
}));

vi.mock("@/lib/panel-guard", () => ({ requirePanel: () => requirePanelMock() }));
vi.mock("@/lib/panel-modules", () => ({ loadModuleDetail: (key: string) => loadModuleDetailMock(key) }));
vi.mock("@/lib/module-manifests", () => ({
  loadModuleManifest: (key: string) => loadModuleManifestMock(key),
}));
vi.mock("@/lib/panel-locale", () => ({ panelLocale: () => "en" }));
// The host injects the platform connection into the page; a fake one keeps this
// render test outside a real request.
vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
}));
vi.mock("@/lib/panel-i18n", () => ({ loadPanelMessages: async () => ({}) }));
vi.mock("@/lib/module-messages", () => ({
  loadModuleMessages: async () => ({ Groups: "Grupos", Imports: "Importaciones" }),
}));
vi.mock("@/components/panel-forbidden", () => ({
  PanelForbidden: () => <p>forbidden</p>,
}));

import { ModulePageHost } from "./module-page-host";

const admin = { user: { role: "admin", id: "u1" } };

const overviewPage = { route: "overview", label: "Overview", icon: "box", group: "module", role: "admin" };

function manifest(pages: unknown[] = [overviewPage]) {
  return { key: "fixture", admin_pages: pages };
}

function detail(state: string) {
  return { ok: true, module: { key: "fixture", name: "Fixture", state } };
}

function render(route = "overview") {
  return ModulePageHost({ moduleKey: "fixture", route });
}

describe("module page host", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePanelMock.mockResolvedValue(admin);
    loadModuleManifestMock.mockResolvedValue(manifest());
    loadModuleDetailMock.mockResolvedValue(detail("active"));
  });

  it("renders a declared page of an active module", async () => {
    const html = renderToStaticMarkup(await render());
    expect(html).toContain("Fixture");
    expect(html).toContain('href="/panel/fixture"');
    expect(html).toContain('href="/panel/fixture/settings"');
    expect(html).toContain('aria-label="Module pages"');
  });

  it("links every declared page and translates its label from the module locales", async () => {
    loadModuleManifestMock.mockResolvedValue(
      manifest([
        overviewPage,
        { route: "groups", label: "Groups", icon: "users", group: "module", role: "admin" },
      ]),
    );
    const html = renderToStaticMarkup(await render());
    expect(html).toContain('href="/panel/fixture/groups"');
    expect(html).toContain("Grupos");
    expect(html).not.toContain(">Groups<");
    expect(html).toContain('aria-current="page"');
  });

  it("404s a route the manifest does not declare", async () => {
    await expect(render("imports")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shows an unavailable screen for an installed-but-inactive module with a link to its settings", async () => {
    loadModuleDetailMock.mockResolvedValue(detail("installed"));
    const html = renderToStaticMarkup(await render());
    expect(html).toContain("This module is installed but not active. Open its settings to activate it.");
    expect(html).toContain('href="/panel/fixture/settings"');
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("shows the disabled screen for a disabled module without exposing its page", async () => {
    loadModuleDetailMock.mockResolvedValue(detail("disabled"));
    const html = renderToStaticMarkup(await render("groups"));
    expect(html).toContain("This module is disabled. Open its settings to configure it or activate it.");
    expect(html).toContain('href="/panel/fixture/settings"');
    expect(html).not.toContain("Groups");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("falls back to the settings page when an active module has no overview", async () => {
    loadModuleManifestMock.mockResolvedValue(
      manifest([{ route: "groups", label: "Groups", icon: "users", group: "module", role: "admin" }]),
    );
    await expect(render("overview")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/panel/fixture/settings");
  });

  it("404s an unknown module key", async () => {
    loadModuleManifestMock.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadModuleDetailMock).not.toHaveBeenCalled();
  });

  it("404s when the package has no component for a declared route", async () => {
    loadModuleManifestMock.mockResolvedValue(
      manifest([{ route: "ghost", label: "Ghost", icon: "box", group: "module", role: "admin" }]),
    );
    await expect(render("ghost")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("checks the panel session before rendering a dates route", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "u1", email: "u@example.com", displayName: "User", role: "admin" },
    });
    const html = renderToStaticMarkup(
      await ModulePageHost({ moduleKey: "dates", route: "overview" }),
    );
    expect(requirePanelMock).toHaveBeenCalled();
    expect(html).toContain("forbidden");
    expect(loadModuleManifestMock).not.toHaveBeenCalled();
  });

  it("forbids a super_admin page to an admin", async () => {
    loadModuleManifestMock.mockResolvedValue(
      manifest([{ route: "overview", label: "Overview", icon: "box", group: "module", role: "super_admin" }]),
    );
    const html = renderToStaticMarkup(await render());
    expect(html).toContain("forbidden");
  });
});
