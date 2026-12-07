import { describe, expect, it, vi } from "vitest";

const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
}));

import ModuleScreenPage from "./page";

describe("/app/<module>", () => {
  it("answers a readable 404 for an unknown module key", async () => {
    await expect(
      ModuleScreenPage({ params: Promise.resolve({ module: "no-existe" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("also 404s a known module until its own screen is delivered", async () => {
    await expect(
      ModuleScreenPage({ params: Promise.resolve({ module: "owe-no" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
