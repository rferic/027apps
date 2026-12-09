import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const requestInstanceMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "es",
}));

vi.mock("@/lib/app/settings", () => ({
  requestInstance: () => requestInstanceMock(),
}));

vi.mock("./actions", () => ({
  signOutAction: async () => {},
}));

import AppSettingsPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "es" as const,
  theme: "dark" as const,
};

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
  requestInstanceMock.mockReset();
  requestInstanceMock.mockResolvedValue("027apps.ericrf.com");
});

describe("/app/settings", () => {
  it("renders the profile, the read-only instance, appearance and the way out", async () => {
    const html = renderToStaticMarkup(await AppSettingsPage());

    expect(html).toContain("Ajustes");
    expect(html).toContain("Ana");
    expect(html).toContain("Miembro");
    expect(html).toContain("027apps.ericrf.com");
    // The instance is shown, never edited from the web client.
    expect(html).toContain("No se puede cambiar desde aquí.");
    expect(html).not.toContain("Cambiar");
    // Nine languages, endonyms, and the theme the profile stores.
    expect(html).toContain("Español");
    expect(html).toContain("Euskara");
    expect(html).toContain('<option value="es" selected="">');
    expect(html).toContain('<option value="dark" selected="">');
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("0.24.0 · web");
  });

  it("asks before signing out, as the app does", async () => {
    const html = renderToStaticMarkup(await AppSettingsPage());

    // The row is a button now, not a form that ends the session on one tap.
    expect(html).toContain('class="app-settings-signout"');
    expect(html).toContain('type="button"');
    expect(html).not.toContain('type="submit"');
  });

  it("links to the three sections under the Ajustes tab", async () => {
    const html = renderToStaticMarkup(await AppSettingsPage());

    expect(html).toContain('href="/app/settings/notifications"');
    expect(html).toContain('href="/app/settings/changelog"');
    expect(html).toContain('href="/app/settings/devices"');
  });

  it("offers the AI integration page under Support, with the same address as the site", async () => {
    const html = renderToStaticMarkup(await AppSettingsPage());

    expect(html).toContain("Soporte");
    expect(html).toContain("Integrar con IA");
    expect(html).toContain('href="/integrations/ai"');
  });
});
