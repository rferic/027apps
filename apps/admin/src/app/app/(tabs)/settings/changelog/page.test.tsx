import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "es",
}));

import AppChangelogPage from "./page";

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue({ id: "u-1" });
});

describe("/app/settings/changelog", () => {
  it("reads every note in the request language, never in English", async () => {
    const html = renderToStaticMarkup(await AppChangelogPage());

    expect(html).toContain("Novedades");
    expect(html).toContain("0.24.0");
    expect(html).toContain("La administración llega a la app");
    expect(html).toContain("Los módulos muestran ya su propio logo.");
    // No note of this language falls back to its English text.
    expect(html).not.toContain("Administration reaches the app");
    expect(html).not.toContain("Modules now show their own logo.");
  });
});
