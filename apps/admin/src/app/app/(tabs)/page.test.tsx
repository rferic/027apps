import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAppSessionMock = vi.fn();
const loadAppHomeMock = vi.fn();

vi.mock("@/lib/app/session", () => ({
  requireAppSession: () => requireAppSessionMock(),
}));

vi.mock("@/lib/request-locale", () => ({
  requestLocale: async () => "en",
}));

vi.mock("@/lib/app/modules", () => ({
  loadAppHome: () => loadAppHomeMock(),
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

    const html = await render();

    expect(html).toContain('href="/app/owe-no"');
    expect(html).toContain('href="/app/todo"');
    expect(html).toContain("OweNo");
    expect(html).toContain("4");
    expect(html).toContain("groups");
    expect(html).toContain("NotNow");
    expect(html).toContain("6");
    expect(html).toContain("tasks");
    expect(html).toContain("With a date");
    expect(html).not.toContain("Nothing here yet");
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
