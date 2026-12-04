import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";

const panelOverviewMock = vi.fn();
const panelTasksMock = vi.fn();

vi.mock("@027apps/todo/domain/panel.js", () => ({
  PANEL_TASKS_PER_PAGE: 20,
  panelOverview: (...args: unknown[]) => panelOverviewMock(...args),
  panelTasks: (...args: unknown[]) => panelTasksMock(...args),
}));
vi.mock("@/lib/todo-actions", () => ({ deleteTaskAction: "delete-task" }));

import TodoOverview from "@027apps/todo/admin/overview/page";

const GROUP = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "🏠 Casa",
  kind: "group" as const,
  ownerName: "Ana",
  memberCount: 2,
  pending: 1,
  done: 1,
  powerEnabled: false,
  powerPeriod: "infinite" as const,
  seasonNumber: 1,
};

const PERSONAL = { ...GROUP, id: "33333333-3333-4333-8333-333333333333", name: "Personal", kind: "personal" as const };

function context(searchParams: Record<string, string | string[] | undefined> = {}): ModulePageContext {
  return {
    moduleKey: "todo",
    caller: { kind: "session", userId: "admin-1", role: "admin" },
    db: {} as ModulePageContext["db"],
    searchParams,
    locale: "en",
    messages: {},
  };
}

async function render(searchParams: Record<string, string | string[] | undefined> = {}) {
  return renderToStaticMarkup(
    await TodoOverview({ context: context(searchParams), actions: { remove: async () => {} } }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  panelOverviewMock.mockResolvedValue({
    groups: [GROUP, PERSONAL],
    pending: 1,
    done: 1,
    withPower: 0,
  });
  panelTasksMock.mockResolvedValue({
    tasks: [
      {
        id: "task-pending",
        groupId: GROUP.id,
        groupName: GROUP.name,
        title: "💡💡 Cambiar la bombilla",
        state: "pending",
        assigneeName: "Pablo",
        recurrence: "weekly",
        dueOn: null,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-07",
      },
      {
        id: "task-done",
        groupId: GROUP.id,
        groupName: GROUP.name,
        title: "Barrer",
        state: "done",
        assigneeName: "",
        recurrence: "none",
        dueOn: "2026-12-05",
        periodStart: null,
        periodEnd: null,
      },
    ],
    total: 21,
    page: 1,
    perPage: 20,
  });
});

describe("todo panel overview", () => {
  it("lists the tasks with their state, holder and period", async () => {
    const html = await render();

    expect(html).toContain("🏠 Casa");
    expect(html).toContain("💡💡 Cambiar la bombilla");
    expect(html).toContain("Pablo");
    expect(html).toContain("2026-12-01 – 2026-12-07");
    expect(html).toContain("Due 2026-12-05");
    expect(html).toContain("Free");
    expect(html).toContain("Pending");
    expect(html).toContain("Done");
  });

  it("renders the list on the standard card surface", async () => {
    const html = await render();

    expect(html).toMatch(/<section[^>]*rounded-card[^>]*bg-surface/);
  });

  it("offers delete only for the pending task", async () => {
    const html = await render();

    expect(html.match(/<form/g) ?? []).toHaveLength(1);
    expect(html).toContain('name="task" value="task-pending"');
    expect(html).not.toContain('name="task" value="task-done"');
  });

  it("paginates on the server and keeps the group filter in the links", async () => {
    const html = await render({ group: GROUP.id });

    expect(panelTasksMock).toHaveBeenCalledWith({ db: {} }, { groupId: GROUP.id, page: 1 });
    expect(html).toContain("Page 1 of 2");
    expect(html).toContain(`href="/panel/todo?group=${GROUP.id}&amp;page=2"`);
    expect(html).toContain("Only the tasks of the selected group.");
  });

  it("ignores a group that is not shaped like an id", async () => {
    await render({ group: "not-an-id" });

    expect(panelTasksMock).toHaveBeenCalledWith({ db: {} }, { page: 1 });
  });
});
