import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const demoRouteDepsMock = vi.fn();
const seedDemoMock = vi.fn();
const clearDemoMock = vi.fn();

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (...args: unknown[]) => requirePanelMock(...args),
}));
vi.mock("@/lib/demo-route-deps", () => ({
  demoRouteDeps: () => demoRouteDepsMock(),
}));
vi.mock("@027apps/core/demo/service.js", () => ({
  seedDemo: (...args: unknown[]) => seedDemoMock(...args),
  clearDemo: (...args: unknown[]) => clearDemoMock(...args),
}));

import { seedDemoAction } from "./demo-actions";

const DEMO_DEPS = { db: { query: vi.fn() }, withTransaction: vi.fn() };
const STATUS = {
  enabled: true,
  production: false,
  seeded: true,
  seeded_at: null,
  members: 3,
  modules: [],
  pending: [],
};

beforeEach(() => {
  requirePanelMock.mockReset();
  demoRouteDepsMock.mockReset();
  seedDemoMock.mockReset();
  clearDemoMock.mockReset();
  demoRouteDepsMock.mockResolvedValue({ demo: DEMO_DEPS });
  seedDemoMock.mockResolvedValue(STATUS);
});

describe("seedDemoAction", () => {
  it("passes the signed-in panel user as the demo operator", async () => {
    requirePanelMock.mockResolvedValue({
      user: { id: "admin-1", email: "root@example.com", displayName: "Root", role: "admin" },
    });

    await expect(seedDemoAction()).resolves.toEqual({ ok: true, demo: STATUS });

    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(demoRouteDepsMock).toHaveBeenCalled();
    expect(seedDemoMock).toHaveBeenCalledWith(DEMO_DEPS, { operatorId: "admin-1" });
  });

  it("returns forbidden without seeding when the panel denies the caller", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "user-1", email: "user@example.com", displayName: "User", role: "user" },
    });

    await expect(seedDemoAction()).resolves.toEqual({ ok: false, reason: "forbidden" });
    expect(seedDemoMock).not.toHaveBeenCalled();
  });
});
