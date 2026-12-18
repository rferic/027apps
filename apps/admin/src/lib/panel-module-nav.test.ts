import { beforeEach, describe, expect, it, vi } from "vitest";

const queryMock = vi.fn();
const loadModuleManifestMock = vi.fn();

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({ settingsDeps: { db: { query: queryMock } } }),
}));
vi.mock("@/lib/module-manifests", () => ({
  loadModuleManifest: (key: string) => loadModuleManifestMock(key),
}));

import { loadPanelModuleNav } from "./panel-module-nav";

const page = (role: "admin" | "super_admin") => ({
  route: "groups",
  label: "Groups",
  icon: "users",
  group: "module",
  role,
});

describe("panel module nav", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryMock.mockResolvedValue({
      rows: [
        { key: "owe-no", name: "OweNo", state: "active" },
        { key: "silent", name: "Silent", state: "active" },
        { key: "finances", name: "Finances", state: "disabled" },
      ],
    });
  });

  it("lists installed modules with pages in catalogue order, including disabled ones", async () => {
    loadModuleManifestMock.mockImplementation(async (key: string) =>
      key === "silent"
        ? { key, name: "Silent", admin_pages: [] }
        : {
            key,
            name: key === "owe-no" ? "OweNo" : "Finances",
            branding: key === "owe-no" ? { color: "teal" } : undefined,
            admin_pages: [page("admin")],
          },
    );

    await expect(loadPanelModuleNav("admin")).resolves.toEqual([
      { key: "owe-no", name: "OweNo", color: "teal", state: "active" },
      { key: "finances", name: "Finances", color: undefined, state: "disabled" },
    ]);
    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining("order by sort_order asc, installed_at desc, key desc"),
    );
  });

  it("keeps an installed module with pages and marks its state", async () => {
    queryMock.mockResolvedValue({
      rows: [{ key: "todo", name: "Todo", state: "installed" }],
    });
    loadModuleManifestMock.mockResolvedValue({
      key: "todo",
      name: "Todo",
      admin_pages: [page("admin")],
    });

    await expect(loadPanelModuleNav("admin")).resolves.toEqual([
      { key: "todo", name: "Todo", color: undefined, state: "installed" },
    ]);
  });

  it("hides a super-admin-only page from an admin", async () => {
    loadModuleManifestMock.mockImplementation(async (key: string) =>
      key === "owe-no"
        ? { key, name: "OweNo", admin_pages: [page("super_admin")] }
        : { key, name: "Silent", admin_pages: [] },
    );

    await expect(loadPanelModuleNav("admin")).resolves.toEqual([]);
    const superAdmin = await loadPanelModuleNav("super_admin");
    expect(superAdmin.map((item) => item.key)).toEqual(["owe-no"]);
  });

  it("hides the Finances import route from the panel navigation while keeping other pages", async () => {
    loadModuleManifestMock.mockImplementation(async (key: string) =>
      key === "finances"
        ? {
            key,
            name: "Finances",
            admin_pages: [
              { route: "movements", label: "Movements", icon: "box", group: "module", role: "admin" },
              { route: "import", label: "Import statement", icon: "add", group: "module", role: "admin" },
            ],
          }
        : { key, name: key, admin_pages: [] },
    );
    await expect(loadPanelModuleNav("admin")).resolves.toEqual([
      { key: "finances", name: "Finances", color: undefined, state: "disabled" },
    ]);

    loadModuleManifestMock.mockImplementation(async (key: string) =>
      key === "finances"
        ? {
            key,
            name: "finances",
            admin_pages: [
              { route: "import", label: "Import statement", icon: "add", group: "module", role: "admin" },
            ],
          }
        : { key, name: key, admin_pages: [] },
    );
    await expect(loadPanelModuleNav("admin")).resolves.toEqual([]);
  });

  it("degrades to an empty menu when the registry is unreachable", async () => {
    queryMock.mockRejectedValue(new Error("down"));
    await expect(loadPanelModuleNav("admin")).resolves.toEqual([]);
  });
});
