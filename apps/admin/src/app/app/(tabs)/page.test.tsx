import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const loadAppHomeMock = vi.fn();
const loadOweHomeSummaryMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

const requestLocaleMock = vi.fn(async () => "en");

vi.mock("@/lib/request-locale", () => ({
  requestLocale: () => requestLocaleMock(),
}));

vi.mock("@/lib/app/modules", () => ({
  loadAppHome: () => loadAppHomeMock(),
}));

vi.mock("@/lib/app/owe-no", () => ({
  loadOweHomeSummary: () => loadOweHomeSummaryMock(),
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

function module(overrides: Record<string, unknown> = {}) {
  return {
    key: "owe-no",
    name: "OweNo",
    version: "1.4.0",
    state: "active" as const,
    actions: [],
    ...overrides,
  };
}

function action(key: string, label: string) {
  return {
    key,
    label,
    icon: "plus",
    screen: key,
    moduleKey: "owe-no",
  };
}

async function render(): Promise<string> {
  return renderToStaticMarkup(await AppHomePage());
}

beforeEach(() => {
  requireAppSessionMock.mockReset();
  requireAppSessionMock.mockResolvedValue(USER);
  loadAppHomeMock.mockReset();
  loadAppHomeMock.mockResolvedValue({ modules: [], widgets: [] });
  loadOweHomeSummaryMock.mockReset();
  loadOweHomeSummaryMock.mockResolvedValue({ totals: [], groups: [], last: null });
  requestLocaleMock.mockReset();
  requestLocaleMock.mockResolvedValue("en");
});

describe("/app home", () => {
  it("shows the greeting and the empty state when there are no modules", async () => {
    const html = await render();

    expect(html).toContain("Hi,");
    expect(html).toContain("Ana");
    expect(html).toContain("Your space");
    expect(html).toContain("Nothing here yet");
    expect(html).toContain("Your modules will appear here once they are active.");
    expect(html).not.toContain("app-home-cards");
    expect(html).not.toContain("app-fab");
  });

  it("renders the server's dashboard summary on a module card", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [
        module({ key: "owe-no", name: "OweNo" }),
        module({ key: "todo", name: "NotNow", version: "1.11.0" }),
      ],
      widgets: [
        {
          key: "owe-no.summary",
          type: "summary",
          title: "Your groups",
          icon: "wallet",
          order: 20,
          moduleKey: "owe-no",
          data: { value: "4", label: "groups", detail: null },
        },
        {
          key: "todo.my_tasks",
          type: "summary",
          title: "Your tasks",
          icon: "check",
          order: 30,
          moduleKey: "todo",
          data: { value: "6", label: "Your tasks", detail: "With a date" },
        },
      ],
    });
    loadOweHomeSummaryMock.mockResolvedValue({
      totals: [
        { currency: "EUR", netMinor: 2407, owedToYouMinor: 2407, youOweMinor: 0 },
      ],
      groups: [{ id: "g-1", name: "Casa", currency: "EUR", amountMinor: 2407 }],
      last: { groupName: "Casa", description: "Supermercado", currency: "EUR", amountMinor: 4815 },
    });

    const html = await render();

    expect(html).toContain('href="/app/owe-no"');
    expect(html).toContain('href="/app/todo"');
    expect(html).toContain("OweNo");
    // OweNo paints its own card: both balances, its groups and the latest one.
    expect(html).toContain("Owed to you");
    expect(html).toContain("€24.07");
    expect(html).toContain("Casa");
    expect(html).toContain("Latest: Supermercado");
    expect(html).toContain("€48.15");
    expect(html).toContain('href="/app/owe-no?new=expense"');
    expect(html).toContain("NotNow");
    expect(html).toContain("6");
    expect(html).toContain("tasks");
    expect(html).toContain("With a date");
    expect(html).not.toContain("Nothing here yet");
  });

  it("paints the instance's module name on the OweNo card too", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [module({ key: "owe-no", name: "Los gastos" })],
      widgets: [
        {
          key: "owe-no.summary",
          type: "summary",
          title: "Your groups",
          icon: "wallet",
          order: 20,
          moduleKey: "owe-no",
          data: { value: "1", label: "group", detail: null },
        },
      ],
    });

    const html = await render();

    expect(html).toContain(">Los gastos</a>");
    expect(html).not.toContain(">OweNo</a>");
  });

  it("falls back to the module cards when no active module ships a widget", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [
        module({ key: "owe-no", name: "OweNo" }),
        module({ key: "todo", name: "NotNow", version: "1.11.0" }),
      ],
      widgets: [],
    });

    const html = await render();

    // As `HomeScreen.kt`: an empty cover is a grid of the modules to open.
    expect(html).toContain("app-mod-grid");
    expect(html).toContain('href="/app/owe-no"');
    expect(html).toContain('href="/app/todo"');
    expect(html).toContain("OweNo");
    expect(html).toContain("NotNow");
    expect(html).toContain("v1.11.0");
    expect(html).not.toContain("app-home-cards");
    expect(html).not.toContain("Nothing here yet");
  });

  it("keeps the FAB over the module cards", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [
        module({ actions: [action("add_expense", "Add expense")] }),
        module({ key: "todo", name: "NotNow", version: "1.11.0" }),
      ],
      widgets: [],
    });

    const html = await render();

    expect(html).toContain("app-mod-grid");
    expect(html).toContain('class="app-fab"');
    expect(html).toContain('aria-label="Add"');
  });

  it("translates the dates widget with the module locales and its params", async () => {
    requestLocaleMock.mockResolvedValue("es");
    loadAppHomeMock.mockResolvedValue({
      modules: [module({ key: "dates", name: "Fechas", version: "1.2.0" })],
      widgets: [
        {
          key: "dates.next",
          type: "summary",
          title: "Days to next event",
          icon: "calendar",
          order: 20,
          moduleKey: "dates",
          data: {
            value: "3",
            label: "Days to next event",
            detail: "{title}",
            params: { title: "Dentista" },
          },
        },
      ],
    });

    const html = await render();

    expect(html).toContain("Fechas");
    expect(html).toContain("Días hasta el próximo evento");
    expect(html).toContain("Dentista");
    expect(html).not.toContain("{title}");
    expect(html).toContain('href="/app/dates"');
  });

  it("does not render a widget of a module that is not active", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [module({ key: "todo", name: "NotNow", state: "disabled" })],
      widgets: [
        {
          key: "todo.my_tasks",
          type: "summary",
          title: "Your tasks",
          icon: "check",
          order: 30,
          moduleKey: "todo",
          data: { value: "6", label: "tasks", detail: null },
        },
      ],
    });

    const html = await render();

    expect(html).not.toContain("app-home-cards");
    expect(html).not.toContain('href="/app/todo"');
  });

  it("keeps the FAB when only dates and papers offer actions", async () => {
    requestLocaleMock.mockResolvedValue("es");
    loadAppHomeMock.mockResolvedValue({
      modules: [
        module({
          key: "dates",
          name: "Fechas",
          actions: [
            {
              key: "new_event",
              label: "New event",
              icon: "add",
              screen: "new_event",
              moduleKey: "dates",
            },
          ],
        }),
        module({
          key: "papers",
          name: "Papeles",
          actions: [
            {
              key: "new_document",
              label: "New document",
              icon: "add",
              screen: "new_document",
              moduleKey: "papers",
            },
          ],
        }),
      ],
      widgets: [],
    });

    const html = await render();

    expect(html).toContain('class="app-fab"');
    expect(html).toContain('aria-label="Añadir"');
    expect(html).toContain('href="/app/dates"');
    expect(html).toContain('href="/app/papers"');
  });

  it("shows the FAB only when an active module offers an action", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [module({ actions: [action("add_expense", "Add expense")] })],
      widgets: [],
    });

    const html = await render();

    expect(html).toContain('class="app-fab"');
    expect(html).toContain('aria-label="Add"');
  });

  it("hides the FAB when no active module offers an action", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [module({ actions: [] })],
      widgets: [],
    });

    expect(await render()).not.toContain("app-fab");
  });

  it("does not let a disabled module's action open the FAB", async () => {
    loadAppHomeMock.mockResolvedValue({
      modules: [
        module({ key: "todo", name: "NotNow", state: "disabled", actions: [action("new_task", "New task")] }),
      ],
      widgets: [],
    });

    expect(await render()).not.toContain("app-fab");
  });

  it("does not depend on the role: a user sees the same client as an admin", async () => {
    const asUser = await render();
    requireAppSessionMock.mockResolvedValue({ ...USER, role: "admin" as const });

    expect(await render()).toBe(asUser);
  });

  it("falls back to the product name when the profile has no display name", async () => {
    requireAppSessionMock.mockResolvedValue({ ...USER, displayName: "" });

    expect(await render()).toContain("027Apps");
  });
});
