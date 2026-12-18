import { describe, expect, it, vi } from "vitest";

const permanentRedirectMock = vi.fn((_href: string) => {
  throw new Error("NEXT_REDIRECT");
});

vi.mock("next/navigation", () => ({
  permanentRedirect: (href: string) => permanentRedirectMock(href),
}));

import LegacyModuleDetailPage, { instant } from "./page";

describe("legacy module detail page", () => {
  it("opts out of the static shell", () => {
    expect(instant).toBe(false);
  });

  it("permanently redirects to the module settings inside its workspace", async () => {
    await expect(
      LegacyModuleDetailPage({ params: Promise.resolve({ key: "owe-no" }) }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(permanentRedirectMock).toHaveBeenCalledWith("/panel/owe-no/settings");
  });
});
