import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const getSessionMock = vi.fn();
const modulesHandlerMock = vi.fn();
const dashboardHandlerMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getSession: () => getSessionMock() },
  }),
}));

vi.mock("@/lib/modules-route-deps", () => ({
  modulesRouteDeps: async () => ({ door: {}, auth: {}, modules: {} }),
}));

vi.mock("@027apps/core/modules/api.js", () => ({
  myModulesRoute: () => modulesHandlerMock,
  dashboardRoute: () => dashboardHandlerMock,
}));

import { activeModules, uniqueActions } from "./selection";
import { loadAppHome, loadAppModules } from "./modules";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function moduleRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    key: "owe-no",
    name: "OweNo",
    version: "1.4.0",
    state: "active",
    app_actions: [
      { key: "add_expense", label: "Add expense", icon: "plus", screen: "owe_expense" },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  redirectMock.mockClear();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: { access_token: "token-123" } } });
  modulesHandlerMock.mockReset();
  dashboardHandlerMock.mockReset();
});

describe("loadAppModules", () => {
  it("reads /me/modules in process with the session bearer and keeps the panel order", async () => {
    modulesHandlerMock.mockResolvedValue(
      json({
        modules: [
          moduleRow({ key: "todo", name: "NotNow", version: "1.11.0" }),
          moduleRow(),
          moduleRow({ key: "recetas", state: "disabled" }),
        ],
        total: 3,
      }),
    );

    const modules = await loadAppModules();

    expect(modules.map((module) => module.key)).toEqual(["todo", "owe-no", "recetas"]);
    expect(modules[0]?.actions).toEqual([
      { key: "add_expense", label: "Add expense", icon: "plus", screen: "owe_expense", moduleKey: "todo" },
    ]);
    const request = modulesHandlerMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe("http://app.internal/api/v1/me/modules?limit=100");
    expect(request.headers.get("authorization")).toBe("Bearer token-123");
  });

  it("does not hide the app behind the loader: the page filters the lifecycle", async () => {
    modulesHandlerMock.mockResolvedValue(
      json({ modules: [moduleRow(), moduleRow({ key: "recetas", state: "disabled" })], total: 2 }),
    );

    const modules = await loadAppModules();

    expect(modules).toHaveLength(2);
    expect(activeModules(modules).map((module) => module.key)).toEqual(["owe-no"]);
  });

  it("deduplicates actions by key in module order", async () => {
    modulesHandlerMock.mockResolvedValue(
      json({
        modules: [
          moduleRow(),
          moduleRow({
            key: "todo",
            app_actions: [
              { key: "add_expense", label: "Add expense", icon: "plus", screen: "owe_expense" },
              { key: "new_task", label: "New task", icon: "add", screen: "new_task" },
            ],
          }),
        ],
        total: 2,
      }),
    );

    const modules = await loadAppModules();

    expect(uniqueActions(modules).map((action) => action.key)).toEqual([
      "add_expense",
      "new_task",
    ]);
    expect(uniqueActions(modules)[0]?.moduleKey).toBe("owe-no");
  });

  it("sends an anonymous caller to the existing login", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });

    await expect(loadAppModules()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(modulesHandlerMock).not.toHaveBeenCalled();
  });

  it("fails the page on a refusal instead of painting an empty grid", async () => {
    modulesHandlerMock.mockResolvedValue(json({ error: { code: "internal" } }, 500));

    await expect(loadAppModules()).rejects.toThrow("app_data_unavailable");
  });

  it("rejects a malformed module row", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [{ key: "owe-no" }] }));

    await expect(loadAppModules()).rejects.toThrow("app_data_unavailable");
  });

  it("rejects a transport failure", async () => {
    modulesHandlerMock.mockRejectedValue(new Error("network down"));

    await expect(loadAppModules()).rejects.toThrow("app_data_unavailable");
  });
});

describe("loadAppHome", () => {
  it("reads modules and the app widgets with one session token", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    dashboardHandlerMock.mockResolvedValue(
      json({
        widgets: [
          {
            key: "owe-no.summary",
            type: "summary",
            title: "Your groups",
            icon: "wallet",
            module_key: "owe-no",
            data: { value: 4, label: "groups" },
          },
        ],
      }),
    );

    const home = await loadAppHome();

    expect(home.modules).toHaveLength(1);
    expect(home.widgets).toEqual([
      {
        key: "owe-no.summary",
        type: "summary",
        title: "Your groups",
        icon: "wallet",
        order: 0,
        moduleKey: "owe-no",
        data: { value: "4", label: "groups", detail: null },
      },
    ]);
    const request = dashboardHandlerMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe("http://app.internal/api/v1/me/dashboard?surface=app");
    expect(getSessionMock).toHaveBeenCalledTimes(1);
  });

  it("drops a malformed widget but keeps the rest", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    dashboardHandlerMock.mockResolvedValue(
      json({
        widgets: [
          { title: "missing key" },
          { key: "todo.my_tasks", title: "Your tasks", module_key: "todo", data: { value: 6 } },
        ],
      }),
    );

    const home = await loadAppHome();

    expect(home.widgets.map((widget) => widget.key)).toEqual(["todo.my_tasks"]);
    expect(home.widgets[0]?.data).toEqual({ value: "6", label: null, detail: null });
  });

  it("fails when the dashboard body is not a widget envelope", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    dashboardHandlerMock.mockResolvedValue(json({ widgets: "nope" }));

    await expect(loadAppHome()).rejects.toThrow("app_data_unavailable");
  });
});
