import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const moveModuleMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidatePathMock(path),
}));

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (min: string) => requirePanelMock(min),
}));

vi.mock("@/lib/module-order", () => ({
  moveModule: (key: string, direction: string) => moveModuleMock(key, direction),
}));

import { reorderModuleAction } from "./order";

const IDLE = { ok: true };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: { id: "admin", email: "admin@example.test", displayName: "Ana", role: "admin" },
  });
  moveModuleMock.mockReset();
  moveModuleMock.mockResolvedValue({ ok: true });
  revalidatePathMock.mockClear();
});

describe("reorderModuleAction", () => {
  it("gates the action before reaching the Core route", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "user", email: "u@example.test", displayName: "U", role: "member" },
    });

    await expect(
      reorderModuleAction(IDLE, form({ key: "expenses", direction: "up" })),
    ).resolves.toEqual({ ok: false, reason: "forbidden" });

    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(moveModuleMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects a key that is not a module key without calling the Core", async () => {
    await expect(
      reorderModuleAction(IDLE, form({ key: "../expenses", direction: "up" })),
    ).resolves.toEqual({ ok: false, reason: "invalid_list" });

    expect(moveModuleMock).not.toHaveBeenCalled();
  });

  it("rejects a direction that is neither up nor down", async () => {
    await expect(
      reorderModuleAction(IDLE, form({ key: "expenses", direction: "left" })),
    ).resolves.toEqual({ ok: false, reason: "invalid_list" });

    expect(moveModuleMock).not.toHaveBeenCalled();
  });

  it("moves the module and repaints the catalogue", async () => {
    await expect(
      reorderModuleAction(IDLE, form({ key: "expenses", direction: "down" })),
    ).resolves.toEqual({ ok: true });

    expect(moveModuleMock).toHaveBeenCalledWith("expenses", "down");
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/modules");
  });

  it("returns a small failure state instead of throwing at the owner", async () => {
    moveModuleMock.mockResolvedValue({ ok: false, reason: "invalid_list", requestId: "req-1" });

    await expect(
      reorderModuleAction(IDLE, form({ key: "expenses", direction: "up" })),
    ).resolves.toEqual({ ok: false, reason: "invalid_list", requestId: "req-1" });

    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});
