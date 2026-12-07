import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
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

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
});

describe("/app/modules", () => {
  it("responds with its heading and the empty state", async () => {
    const html = renderToStaticMarkup(await AppModulesPage());

    expect(html).toContain("Modules");
    expect(html).toContain("Nothing here yet");
    expect(html).toContain("Your modules will appear here once they are active.");
  });
});
