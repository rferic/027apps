import { describe, expect, it, vi } from "vitest";

const permanentRedirectMock = vi.fn((_href: string) => {
  throw new Error("NEXT_REDIRECT");
});

vi.mock("next/navigation", () => ({
  permanentRedirect: (href: string) => permanentRedirectMock(href),
}));

import LegacyModuleSettingsPage from "./page";

describe("legacy module settings page", () => {
  it("permanently redirects to the module settings inside its workspace", async () => {
    await expect(
      LegacyModuleSettingsPage({ params: Promise.resolve({ key: "owe-no" }) }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(permanentRedirectMock).toHaveBeenCalledWith("/panel/owe-no/settings");
  });
});
