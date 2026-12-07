import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

import AppHomePage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "es" as const,
  theme: "system" as const,
};

async function render(): Promise<string> {
  return renderToStaticMarkup(await AppHomePage());
}

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
});

describe("/app home", () => {
  it("shows only the greeting and the empty state", async () => {
    const html = await render();

    expect(html).toContain("Hi,");
    expect(html).toContain("Ana");
    expect(html).toContain("Your space");
    expect(html).toContain("Nothing here yet");
    expect(html).toContain("Your modules will appear here once they are active.");
  });

  it("does not depend on the role: a user sees the same client as an admin", async () => {
    const asUser = await render();
    requireAppSessionMock.mockResolvedValue({ ...USER, role: "admin" as const });
    const asAdmin = await render();

    expect(asAdmin).toBe(asUser);
  });

  it("falls back to the product name when the profile has no display name", async () => {
    requireAppSessionMock.mockResolvedValue({ ...USER, displayName: "" });

    expect(await render()).toContain("027Apps");
  });
});
