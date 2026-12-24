import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppModule, AppWidget } from "@/lib/app/types";

const requireAppSessionMock = vi.fn();
const loadAppModulesWithWidgetsMock = vi.fn();
const loadModuleMessagesMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

vi.mock("@/lib/app/modules", () => ({
  loadAppModulesWithWidgets: () => loadAppModulesWithWidgetsMock(),
}));

vi.mock("@/lib/module-messages", () => ({
  loadModuleMessages: (key: string) => loadModuleMessagesMock(key),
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

const OWE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="7"/></svg>';
const TODO_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16v16H4z"/></svg>';

function module(overrides: Partial<AppModule> = {}): AppModule {
  return {
    key: "owe-no",
    name: "OweNo",
    version: "1.4.0",
    state: "active",
    actions: [],
    color: "emerald",
    iconSvg: OWE_ICON,
    ...overrides,
  };
}

function widget(overrides: Partial<AppWidget> = {}): AppWidget {
  return {
    key: "owe-no.summary",
    type: "summary",
    title: "Your groups",
    icon: "wallet",
    order: 20,
    moduleKey: "owe-no",
    data: { value: "3", label: "groups", detail: null },
    ...overrides,
  };
}

const FIVE_MODULES = [
  module({ key: "owe-no", name: "OweNo" }),
  module({ key: "todo", name: "NotNow", color: "indigo", iconSvg: TODO_ICON }),
  module({ key: "finances", name: "Finances", color: "graphite", iconSvg: null }),
  module({ key: "dates", name: "Dates", color: "fuchsia", iconSvg: null }),
  module({ key: "papers", name: "Papers", color: "cyan", iconSvg: null }),
];

function eightModules(): AppModule[] {
  return [
    ...FIVE_MODULES,
    module({ key: "events", name: "Events", color: "violet", iconSvg: null }),
    module({ key: "documents", name: "Documents", color: "blue", iconSvg: null }),
    module({ key: "notes", name: "Notes", color: "amber", iconSvg: null }),
  ];
}

function sampleWidgets(): AppWidget[] {
  return [
    widget(),
    widget({
      key: "todo.my_tasks",
      moduleKey: "todo",
      title: "Your tasks",
      icon: "check",
      order: 30,
      data: { value: "4", label: "Your tasks", detail: "With a date" },
    }),
    widget({
      key: "finances.summary",
      moduleKey: "finances",
      title: "Spending",
      icon: "wallet",
      order: 10,
      data: {
        value: "124000",
        label: "EUR",
        detail: "1",
        currency: "EUR",
        amountMinor: 124000,
        count: 1,
      },
    }),
    widget({
      key: "dates.next",
      moduleKey: "dates",
      title: "Days to next event",
      icon: "calendar",
      order: 20,
      data: { value: "2", label: "Days to next event", detail: "{title}", params: { title: "Dentist" } },
    }),
    widget({
      key: "papers.summary",
      moduleKey: "papers",
      title: "Next renewal",
      icon: "file",
      order: 40,
      data: { value: "4", label: "Next renewal", detail: "Passport" },
    }),
  ];
}

async function render(
  modules: AppModule[] = [],
  widgets: AppWidget[] = [],
): Promise<string> {
  loadAppModulesWithWidgetsMock.mockResolvedValue({ modules, widgets });
  return renderToStaticMarkup(await AppModulesPage());
}

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
  loadAppModulesWithWidgetsMock.mockReset();
  loadAppModulesWithWidgetsMock.mockResolvedValue({ modules: [], widgets: [] });
  loadModuleMessagesMock.mockReset();
  loadModuleMessagesMock.mockResolvedValue({});
});

describe("/app/modules", () => {
  it("shows the approved empty state with header count, not an empty list", async () => {
    const html = await render();

    expect(html).toContain("Modules");
    expect(html).toContain("No active modules");
    expect(html).toContain("No modules yet");
    expect(html).toContain(
      "Ask an administrator to activate one for you. When they do, it appears here.",
    );
    expect(html).toContain(
      "The app has no store: modules are activated by whoever runs the instance.",
    );
    expect(html).not.toContain("app-modlist-row");
    expect(html).not.toContain("action-dock");
  });

  it("hides a module that is not active and stays empty", async () => {
    const html = await render([
      module({ key: "recetas", name: "Recetas", state: "disabled" }),
    ]);

    expect(html).not.toContain("Recetas");
    expect(html).toContain("No modules yet");
    expect(html).not.toContain("app-modlist-row");
  });

  it("paints one row per module with its own icon and colour, and drops the version", async () => {
    const html = await render(
      [
        module({ key: "todo", name: "NotNow", color: "indigo", iconSvg: TODO_ICON }),
        module(),
      ],
      [widget({ moduleKey: "todo", key: "todo.my_tasks", data: { value: "0", label: null, detail: "Nothing pending" } })],
    );

    expect(html.match(/class="app-modlist-row"/g)).toHaveLength(2);
    expect(html.match(/class="app-mod-glyph"/g)).toHaveLength(2);
    expect(html).toContain(encodeURIComponent(OWE_ICON));
    expect(html).toContain(encodeURIComponent(TODO_ICON));
    expect(html).toContain("var(--module-indigo, currentColor)");
    expect(html).not.toContain("v1.4.0");
    expect(html).toContain("2 active modules");
  });

  it("keeps the module initial in its tile when the package ships no icon", async () => {
    const html = await render([module({ key: "finances", name: "Finances", iconSvg: null })]);

    expect(html).not.toContain("app-mod-glyph");
    expect(html).toMatch(/class="app-modlist-tile"[^>]*>F<\/span>/);
  });

  it("renders the live status and badge from the dashboard widgets", async () => {
    const html = await render(FIVE_MODULES, sampleWidgets());

    expect(html).toContain("5 active modules");
    expect(html).toContain("3 groups");
    expect(html).toContain("4 open tasks");
    expect(html).toContain('class="app-modlist-badge"');
    expect(html).toContain(">4</span>");
    expect(html).toContain("Spent this month");
    expect(html).toContain("Next: Dentist");
    expect(html).toContain("Next renewal: Passport · 4 days");
    expect(html).toContain("app-modlist-status--urgent");
  });

  it("keeps the normal row density and hides search at five modules", async () => {
    const html = await render(FIVE_MODULES, sampleWidgets());

    expect(html).not.toContain("app-modlist--compact");
    expect(html).not.toContain("app-modlist-tools");
    expect(html).not.toContain('type="search"');
    expect(html).not.toContain("With news");
    expect(html.match(/class="app-modlist-row"/g)).toHaveLength(5);
  });

  it("switches to compact rows, search and news filter from eight modules", async () => {
    const html = await render(eightModules(), sampleWidgets());

    expect(html).toContain("8 active modules");
    expect(html).toContain("app-modlist--compact");
    expect(html).toContain("app-modlist-tools");
    expect(html).toContain('type="search"');
    expect(html).toContain('aria-label="Search modules"');
    expect(html).toContain('placeholder="Search by name or status"');
    expect(html).toContain("With news");
    expect(html).toContain("(2)");
    expect(html).toContain('role="status"');
    expect(html.match(/class="app-modlist-row"/g)).toHaveLength(8);
  });

  it("renders the Add dock only while an active module offers an action", async () => {
    const withoutActions = await render(FIVE_MODULES, sampleWidgets());
    expect(withoutActions).not.toContain("action-dock");
    expect(withoutActions).not.toContain('aria-haspopup="dialog"');

    const withActions = await render(
      [
        module({
          actions: [
            {
              key: "add_expense",
              label: "Add expense",
              icon: "plus",
              screen: "owe_expense",
              moduleKey: "owe-no",
            },
          ],
        }),
      ],
      [widget()],
    );
    expect(withActions).toContain('class="action-dock app-modlist-dock"');
    expect(withActions).toContain('aria-haspopup="dialog"');
    expect(withActions).toContain('aria-expanded="false"');
    expect(withActions).toContain(">Add</span>");
  });

  it("renders only the active modules in the order the panel fixed", async () => {
    const html = await render([
      module({ key: "todo", name: "NotNow", color: "indigo", iconSvg: TODO_ICON }),
      module({ key: "recetas", name: "Recetas", state: "disabled" }),
      module(),
    ]);

    expect(html.indexOf("NotNow")).toBeLessThan(html.indexOf("OweNo"));
    expect(html.indexOf("Recetas")).toBe(-1);
    expect(html).toContain('href="/app/todo"');
    expect(html).toContain('href="/app/owe-no"');
    expect(html).toContain("app-modlist");
    expect(html).not.toContain("No modules yet");
  });

  it("still renders the list with names when the dashboard widgets are unavailable", async () => {
    const html = await render(FIVE_MODULES, []);

    expect(html.match(/class="app-modlist-row"/g)).toHaveLength(5);
    expect(html).not.toContain("app-modlist-status");
  });
});
