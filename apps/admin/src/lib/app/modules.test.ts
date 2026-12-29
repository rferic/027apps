import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const getSessionMock = vi.fn();
const modulesHandlerMock = vi.fn();
const dashboardHandlerMock = vi.fn();
const readModuleIconMock = vi.hoisted(() => vi.fn());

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

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "es",
}));

vi.mock("@027apps/core/modules/api.js", () => ({
  myModulesRoute: () => modulesHandlerMock,
  dashboardRoute: () => dashboardHandlerMock,
}));

vi.mock("@027apps/core/modules/service.js", () => ({
  readModuleIcon: readModuleIconMock,
}));

import { actionHref, actionLabel, activeModules, uniqueActions } from "./selection";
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
  readModuleIconMock.mockReset();
  readModuleIconMock.mockImplementation(async (_deps: unknown, key: string) => ({
    color: key === "todo" ? "indigo" : "emerald",
    svg: `<svg data-module="${key}"/>`,
  }));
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
    expect(request.url).toBe("http://app.internal/api/v1/me/modules?limit=100&locale=es");
    expect(request.headers.get("authorization")).toBe("Bearer token-123");
  });

  it("sends the request language so names match the language the app paints", async () => {
    // The app renders in the cookie/Accept-Language locale; `/me/modules`
    // resolves with the profile's when no `locale` is sent.
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));

    await loadAppModules();

    const request = modulesHandlerMock.mock.calls[0]?.[0] as Request;
    expect(new URL(request.url).searchParams.get("locale")).toBe("es");
  });

  it("attaches each module's own icon and colour, read server-side from its package", async () => {
    modulesHandlerMock.mockResolvedValue(
      json({ modules: [moduleRow(), moduleRow({ key: "todo", name: "NotNow" })], total: 2 }),
    );

    const modules = await loadAppModules();

    expect(modules.map((module) => [module.key, module.color, module.iconSvg])).toEqual([
      ["owe-no", "emerald", '<svg data-module="owe-no"/>'],
      ["todo", "indigo", '<svg data-module="todo"/>'],
    ]);
  });

  it("keeps the module when its package has no icon to read", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    readModuleIconMock.mockResolvedValue({ color: "emerald", svg: null });

    const [module] = await loadAppModules();

    expect(module?.iconSvg).toBeNull();
    expect(module?.name).toBe("OweNo");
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

  it("opens each action's own form and falls back to the module root", () => {
    const action = (key: string, screen: string, moduleKey = "todo") => ({
      key,
      label: key,
      icon: "plus",
      screen,
      moduleKey,
    });

    expect(actionHref(action("new_task", "new_task"))).toBe("/app/todo/new");
    expect(actionHref(action("new_event", "new_event", "dates"))).toBe("/app/dates/new");
    expect(actionHref(action("new_routine", "new_routine", "routines"))).toBe("/app/routines/new");
    expect(actionHref(action("new_document", "new_document", "papers"))).toBe(
      "/app/papers/new",
    );
    expect(actionHref(action("add_expense", "owe_expense", "owe-no"))).toBe(
      "/app/owe-no?new=expense",
    );
    // Movement and expense share the sheet, as in `AppRoot.kt`.
    expect(actionHref(action("add_movement", "owe_movement", "owe-no"))).toBe(
      "/app/owe-no?new=expense",
    );
    // A screen the web does not have yet opens the module, never a dead route.
    expect(actionHref(action("add_note", "notes", "fixture"))).toBe("/app/fixture");
  });

  it("translates the known action labels and keeps an unknown one as shipped", () => {
    const tr = (text: string) =>
      (
        {
          "Add expense": "Añadir gasto",
          "New task": "Nueva tarea",
          "New event": "Nuevo evento",
          "New document": "Nuevo documento",
          "New routine": "Nueva rutina",
        } as Record<string, string>
      )[text] ?? text;
    const action = (key: string, label: string) => ({
      key,
      label,
      icon: "add",
      screen: key,
      moduleKey: "dates",
    });

    expect(actionLabel(action("new_event", "New event"), tr)).toBe("Nuevo evento");
    expect(actionLabel(action("new_document", "New document"), tr)).toBe("Nuevo documento");
    expect(actionLabel(action("new_routine", "New routine"), tr)).toBe("Nueva rutina");
    expect(actionLabel(action("other", "Other"), tr)).toBe("Other");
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

  it("keeps the finance resolver's minor-unit amount, currency and count", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    dashboardHandlerMock.mockResolvedValue(
      json({
        widgets: [
          {
            key: "finances.summary",
            type: "summary",
            title: "Spending",
            icon: "wallet",
            module_key: "finances",
            data: {
              value: 123450,
              label: "EUR",
              detail: 3,
              currency: "EUR",
              month_total_minor: 123450,
              imports_this_month: 3,
            },
          },
        ],
      }),
    );

    const home = await loadAppHome();

    expect(home.widgets[0]?.data).toEqual({
      value: "123450",
      label: "EUR",
      detail: "3",
      currency: "EUR",
      amountMinor: 123450,
      count: 3,
    });
  });

  it("keeps the widget's params so the app can interpolate them", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    dashboardHandlerMock.mockResolvedValue(
      json({
        widgets: [
          {
            key: "dates.next",
            type: "summary",
            title: "Days to next event",
            icon: "calendar",
            module_key: "dates",
            data: {
              value: 3,
              label: "Days to next event",
              detail: "{title}",
              params: { title: "Dentist", count: 2, ignored: ["not", "scalar"], empty: null },
            },
          },
        ],
      }),
    );

    const home = await loadAppHome();

    expect(home.widgets[0]?.data).toEqual({
      value: "3",
      label: "Days to next event",
      detail: "{title}",
      params: { title: "Dentist", count: 2 },
    });
  });

  it("fails when the dashboard body is not a widget envelope", async () => {
    modulesHandlerMock.mockResolvedValue(json({ modules: [moduleRow()], total: 1 }));
    dashboardHandlerMock.mockResolvedValue(json({ widgets: "nope" }));

    await expect(loadAppHome()).rejects.toThrow("app_data_unavailable");
  });
});
