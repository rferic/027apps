import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = { current: "/app" };
const requireAppSessionMock = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "es",
}));

import TabsLayout from "./layout";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "es" as const,
  theme: "dark" as const,
};

async function render(): Promise<string> {
  return renderToStaticMarkup(await TabsLayout({ children: <p>page content</p> }));
}

beforeEach(() => {
  pathname.current = "/app";
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
});

describe("(tabs) layout", () => {
  it("renders the content and the three translated tabs", async () => {
    const html = await render();

    expect(html).toContain("page content");
    expect(html).toContain('aria-label="Navegación principal"');
    for (const label of ["Inicio", "Módulos", "Ajustes"]) expect(html).toContain(label);
  });

  it("marks the tab that owns the current route", async () => {
    pathname.current = "/app/settings";
    const html = await render();
    const current = html.match(/<a [^>]*aria-current="page"[^>]*>/)?.[0] ?? "";

    expect(current).toContain('href="/app/settings"');
  });

  it("sends an anonymous visitor to the existing login before painting the tabs", async () => {
    requireAppSessionMock.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");
  });
});
