import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoGroupDetail: vi.fn(),
  loadTodoRequests: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({
  loadTodoGroupDetail: mocks.loadTodoGroupDetail,
  loadTodoRequests: mocks.loadTodoRequests,
}));
const live = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/components/app/live-refresh", () => ({
  LiveRefresh: (props: { enabled: boolean; screen: string; id: string }) =>
    `LIVE|${props.screen}|${props.id}|${props.enabled}`,
}));
vi.mock("@/lib/app/live-updates", () => ({
  loadLiveUpdatesEnabled: async () => live.enabled,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/app/todo/requests/request-task-button", () => ({
  RequestTaskButton: (props: { taskId: string; labels: { ask: string } }) =>
    `ASK|${props.taskId}|${props.labels.ask}`,
}));
vi.mock("@/components/app/todo/show-done-toggle", () => ({
  ShowDoneToggle: (props: { checked: boolean; basePath: string }) =>
    `SHOWDONE|${props.checked}|${props.basePath}`,
}));
vi.mock("@/components/app/todo/group-task-controls", () => ({
  GroupTaskState: (props: { taskId: string; done: boolean; enabled: boolean }) =>
    `STATE|${props.taskId}|done=${props.done}|enabled=${props.enabled}`,
  GroupTaskClaim: (props: { taskId: string }) => `CLAIM|${props.taskId}`,
  GroupTaskDelete: (props: { taskId: string; groupId: string }) =>
    `DELETE|${props.taskId}|${props.groupId}`,
}));

import TodoGroupPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const GROUP = "11111111-1111-4111-8111-111111111111";
const TASK = "22222222-2222-4222-8222-222222222222";

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: TASK,
    groupId: GROUP,
    title: "Reservar el parking",
    notes: null,
    power: 2,
    assigneeId: "u-2",
    assigneeName: "Javier",
    state: "pending" as const,
    recurrence: "none" as const,
    keepAssignee: false,
    plannedOn: null,
    plannedTime: null,
    dueOn: "2026-12-08",
    dueTime: null,
    periodStart: "2026-12-07",
    periodEnd: "2026-12-07",
    repeatUntil: null,
    completedAt: null,
    createdAt: "2026-12-01T10:00:00.000000Z",
    ...overrides,
  };
}

function group(overrides: Record<string, unknown> = {}) {
  return {
    id: GROUP,
    name: "Casa",
    kind: "group" as const,
    ownerId: "u-1",
    timezone: "Europe/Madrid",
    powerEnabled: true,
    powerPeriod: "infinite" as const,
    seasonNumber: 2,
    seasonStartedOn: "2026-12-01",
    ...overrides,
  };
}

async function render(id = GROUP, done?: string): Promise<string> {
  return renderToStaticMarkup(
    await TodoGroupPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve(done === undefined ? {} : { done }),
    }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoGroupDetail.mockResolvedValue({ group: group(), tasks: [] });
  mocks.loadTodoRequests.mockResolvedValue([]);
  live.enabled = true;
});

describe("/app/todo/groups/[id]", () => {
  it("renders the list's doors: requests, power and settings", async () => {
    const html = await render();

    expect(html).toContain("Casa");
    expect(html).toContain("0 pending");
    expect(html).toContain('href="/app/todo/requests"');
    expect(html).toContain(`href="/app/todo/groups/${GROUP}/power"`);
    expect(html).toContain(`href="/app/todo/groups/${GROUP}/settings"`);
    expect(html).toContain(`href="/app/todo/new?group=${GROUP}"`);
    expect(html).toContain(`SHOWDONE|false|/app/todo/groups/${GROUP}`);
  });

  it("counts the open requests on the mail icon of the group", async () => {
    mocks.loadTodoRequests.mockResolvedValue([
      { id: "r-1", state: "pending" },
      { id: "r-2", state: "pending" },
      { id: "r-3", state: "accepted" },
    ]);

    const html = await render();

    expect(html).toContain("app-icon-badge");
    expect(html).toContain(">2<");
  });

  it("paints the planned day and the deadline as two chips", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue({
      group: group(),
      tasks: [task({ plannedOn: "2026-12-06", plannedTime: "09:30" })],
    });

    const html = await render();

    expect(html).toContain("Planned for Dec 6, 2026 · 09:30");
    expect(html).toContain("Due: Dec 8, 2026");
  });

  it("colours the deadline red once the list's day is over, in the list's zone", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue({
      group: group(),
      tasks: [
        task({ id: "past", title: "Vieja", dueOn: "2020-01-01", dueTime: "10:00" }),
        task({ id: "future", title: "Futura", dueOn: "2999-01-01", dueTime: "10:00" }),
        task({ id: "done", title: "Hecha", dueOn: "2019-05-05", state: "done", assigneeId: "u-1" }),
      ],
    });

    const html = await render(GROUP, "1");

    expect(html).toMatch(/app-todo-tag--bad[^>]*>Due: Jan 1, 2020/);
    expect(html).not.toMatch(/app-todo-tag--bad[^>]*>Due: Jan 1, 2999/);
    // A finished task is history: its old deadline is never painted as overdue.
    expect(html).toMatch(/app-todo-tag[^>]*>Due: May 5, 2019/);
    expect(html).not.toMatch(/app-todo-tag--bad[^>]*>Due: May 5, 2019/);
  });

  it("asks for somebody else's task, offers a free one and deletes what the caller may", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue({
      group: group(),
      tasks: [
        task(),
        task({ id: "free", title: "Sacar la basura", assigneeId: null, assigneeName: "" }),
        task({ id: "mine", title: "Poner la lavadora", assigneeId: "u-1", assigneeName: "Ana" }),
      ],
    });

    const html = await render();

    expect(html).toContain("3 pending");
    expect(html).toContain(`ASK|${TASK}|Ask for it`);
    expect(html).not.toContain("ASK|free|");
    expect(html).not.toContain("ASK|mine|");
    expect(html).toContain("CLAIM|free");
    expect(html).not.toContain("CLAIM|mine");
    // Only the holder deletes a held task; a free task is nobody's to keep.
    expect(html).not.toContain(`DELETE|${TASK}|`);
    expect(html).toContain(`DELETE|free|${GROUP}`);
    expect(html).toContain(`DELETE|mine|${GROUP}`);
    expect(html).toContain(`STATE|${TASK}|done=false|enabled=false`);
    expect(html).toContain("STATE|free|done=false|enabled=false");
    expect(html).toContain("STATE|mine|done=false|enabled=true");
    expect(html).toContain("Yours");
  });

  it("hides the done tasks until «Show done» is on", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue({
      group: group(),
      tasks: [task({ id: "done", title: "Tarea hecha", state: "done", assigneeId: "u-1" })],
    });

    const hidden = await render();
    expect(hidden).toContain("SHOWDONE|false|");
    expect(hidden).not.toContain("Tarea hecha");

    const shown = await render(GROUP, "1");
    expect(shown).toContain("SHOWDONE|true|");
    expect(shown).toContain("Tarea hecha");
    expect(shown).toContain("STATE|done|done=true|enabled=true");
    expect(shown).toContain(`DELETE|done|${GROUP}`);
    expect(shown).not.toContain("CLAIM|done");
    expect(shown).not.toContain("ASK|done|");
    // The holder of a finished task is history, as in the app's card.
    expect(shown).not.toContain("Yours</span>");
  });

  it("opens the live channel for this list only when the instance switch is on", async () => {
    live.enabled = true;
    const on = await render();
    expect(on).toContain(`LIVE|todo|${GROUP}|true`);

    live.enabled = false;
    const off = await render();
    expect(off).toContain(`LIVE|todo|${GROUP}|false`);
  });

  it("answers a readable 404 for a list the caller does not belong to", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue(null);

    await expect(
      TodoGroupPage({
        params: Promise.resolve({ id: GROUP }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("refuses a malformed id before reading anything", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadTodoGroupDetail).not.toHaveBeenCalled();
  });
});
