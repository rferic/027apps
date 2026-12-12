import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoLists: vi.fn(),
  loadMyTasks: vi.fn(),
  loadTodoRequests: vi.fn(),
  loadAppModules: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/todo", () => ({
  loadTodoLists: mocks.loadTodoLists,
  loadMyTasks: mocks.loadMyTasks,
  loadTodoRequests: mocks.loadTodoRequests,
}));
vi.mock("@/components/app/todo/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("@/app/app/todo/actions", () => ({
  createListAction: vi.fn(),
  completeTaskAction: vi.fn(),
  reopenTaskAction: vi.fn(),
}));

import TodoListsPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function list(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Casa",
    kind: "group" as const,
    ownerId: "u-1",
    timezone: "Europe/Madrid",
    powerEnabled: true,
    powerPeriod: "infinite" as const,
    seasonNumber: 1,
    seasonStartedOn: "2026-12-01",
    memberCount: 4,
    pendingCount: 3,
    taskCount: 5,
    doneCount: 3,
    ...overrides,
  };
}

function task(state: "pending" | "done") {
  return { id: `t-${state}`, state };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoLists.mockResolvedValue([]);
  mocks.loadMyTasks.mockResolvedValue([]);
  mocks.loadTodoRequests.mockResolvedValue([]);
  mocks.loadAppModules.mockResolvedValue([]);
});

describe("/app/todo", () => {
  it("shows the lists' empty state and does not offer a task without one", async () => {
    const html = renderToStaticMarkup(await TodoListsPage());

    expect(html).toContain("NotNow");
    expect(html).toContain("My tasks");
    expect(html).toContain("No lists yet.");
    expect(html).toContain("Create the first list to add tasks.");
    expect(html).not.toContain("app-todo-lists");
    expect(html).not.toContain('href="/app/todo/new"');
  });

  it("paints the name the instance gave the module, not the factory one", async () => {
    // A renamed instance must read the same everywhere: the grid already does.
    mocks.loadAppModules.mockResolvedValue([
      { key: "todo", name: "Tareas de casa", version: "1.11.0", state: "active", actions: [] },
    ]);

    const html = renderToStaticMarkup(await TodoListsPage());

    expect(html).toContain('class="app-page-title">Tareas de casa<');
    expect(html).not.toContain(">NotNow<");
  });

  it("renders one row per list with its members, pending count and ring", async () => {
    mocks.loadTodoLists.mockResolvedValue([
      list(),
      list({ id: "l-2", name: "Viaje a Cádiz", memberCount: 5, pendingCount: 1, taskCount: 5, doneCount: 2 }),
    ]);
    mocks.loadMyTasks.mockResolvedValue([task("pending"), task("pending"), task("pending")]);

    const html = renderToStaticMarkup(await TodoListsPage());

    expect(html).toContain("Casa");
    expect(html).toContain("4 members");
    expect(html).toContain("3 pending");
    expect(html).toContain("60%");
    expect(html).toContain("Viaje a Cádiz");
    expect(html).toContain("5 members");
    expect(html).toContain("40%");
    expect(html).toContain("3 pending for you");
    expect(html).toContain('href="/app/todo/new"');
    expect(html).toContain("New list");
    expect(html).toContain('href="/app/todo/groups/11111111-1111-4111-8111-111111111111"');
    expect(html).toContain('href="/app/todo/requests"');
  });

  it("counts the open requests on the mail icon", async () => {
    mocks.loadTodoRequests.mockResolvedValue([
      { id: "r-1", state: "pending" },
      { id: "r-2", state: "pending" },
      { id: "r-3", state: "accepted" },
    ]);

    const html = renderToStaticMarkup(await TodoListsPage());

    expect(html).toContain("app-icon-badge");
    expect(html).toContain(">2<");
  });

  it("shows a list without tasks as empty instead of inventing rows", async () => {
    mocks.loadTodoLists.mockResolvedValue([
      list({ pendingCount: 0, taskCount: 0, doneCount: 0 }),
    ]);

    const html = renderToStaticMarkup(await TodoListsPage());

    expect(html).toContain("Casa");
    expect(html).toContain("No pending tasks");
    expect(html).toContain("0%");
  });

  it("does not load anything without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(TodoListsPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadTodoLists).not.toHaveBeenCalled();
    expect(mocks.loadMyTasks).not.toHaveBeenCalled();
  });
});
