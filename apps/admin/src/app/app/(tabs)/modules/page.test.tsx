import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const loadAppModulesMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

vi.mock("@/lib/app/modules", () => ({
  loadAppModules: () => loadAppModulesMock(),
}));

import AppModulesPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "es" as const,
  theme: "system" as const,
};

const OWE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="7"/></svg>';
const TODO_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16v16H4z"/></svg>';

function module(overrides: Record<string, unknown> = {}) {
  return {
    key: "owe-no",
    name: "OweNo",
    version: "1.4.0",
    state: "active" as const,
    actions: [],
    color: "emerald",
    iconSvg: OWE_ICON,
    ...overrides,
  };
}

async function render(): Promise<string> {
  return renderToStaticMarkup(await AppModulesPage());
}

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
  loadAppModulesMock.mockReset();
  loadAppModulesMock.mockResolvedValue([]);
});

describe("/app/modules", () => {
  it("shows the empty state, not an empty grid, when there are no modules", async () => {
    const html = await render();

    expect(html).toContain("Modules");
    expect(html).toContain("Only your active modules");
    expect(html).toContain("Nothing here yet");
    expect(html).toContain(
      "Nothing to open yet. Ask an administrator to grant you a module.",
    );
    expect(html).not.toContain("app-mod-grid");
  });

  it("hides a module that is not active", async () => {
    loadAppModulesMock.mockResolvedValue([
      module({ key: "recetas", name: "Recetas", state: "disabled" }),
    ]);

    const html = await render();

    expect(html).not.toContain("Recetas");
    expect(html).not.toContain("app-mod-grid");
  });

  it("paints both modules with their own icon and colour", async () => {
    loadAppModulesMock.mockResolvedValue([
      module({ key: "todo", name: "NotNow", color: "indigo", iconSvg: TODO_ICON }),
      module({ key: "owe-no", name: "OweNo", color: "emerald", iconSvg: OWE_ICON }),
    ]);

    const html = await render();

    expect(html.match(/class="app-mod-glyph"/g)).toHaveLength(2);
    expect(html).toContain(encodeURIComponent(OWE_ICON));
    expect(html).toContain(encodeURIComponent(TODO_ICON));
    expect(html).toContain("var(--module-indigo, currentColor)");
  });

  it("keeps the initial of a module that ships no icon", async () => {
    loadAppModulesMock.mockResolvedValue([
      module({ key: "todo", name: "NotNow", iconSvg: null }),
    ]);

    const html = await render();

    expect(html).not.toContain("app-mod-glyph");
    expect(html).toContain(">N<");
  });

  it("renders only the active modules in the order the panel fixed", async () => {
    loadAppModulesMock.mockResolvedValue([
      module({ key: "todo", name: "NotNow", version: "1.11.0" }),
      module({ key: "recetas", name: "Recetas", state: "disabled" }),
      module({ key: "owe-no", name: "OweNo", version: "1.4.0" }),
    ]);

    const html = await render();

    expect(html.indexOf("NotNow")).toBeLessThan(html.indexOf("OweNo"));
    expect(html.indexOf("Recetas")).toBe(-1);
    expect(html).toContain('href="/app/todo"');
    expect(html).toContain('href="/app/owe-no"');
    expect(html).toContain("v1.11.0");
    expect(html).toContain("v1.4.0");
    expect(html).not.toContain("Nothing here yet");
  });
});
