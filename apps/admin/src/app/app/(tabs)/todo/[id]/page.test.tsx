import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoTaskDetail: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({ loadTodoTaskDetail: mocks.loadTodoTaskDetail }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/app/todo/task-detail-actions", () => ({
  TaskDetailActions: (props: {
    canClaim: boolean;
    canComplete: boolean;
    canReopen: boolean;
    canRelease: boolean;
    canDelete: boolean;
    backHref: string;
    labels: { claim: string; complete: string; undo: string; release: string };
  }) =>
    `ACTIONS|claim=${props.canClaim}|complete=${props.canComplete}|reopen=${props.canReopen}|release=${props.canRelease}|delete=${props.canDelete}|back=${props.backHref}|${props.labels.complete}`,
}));
vi.mock("@/components/app/todo/edit-task-button", () => ({
  EditTaskButton: (props: { editLabel: string; powerEnabled: boolean; userId: string }) =>
    `EDIT|${props.editLabel}|power=${props.powerEnabled}|user=${props.userId}`,
}));
vi.mock("@/app/app/todo/actions", () => ({
  claimTaskAction: vi.fn(),
  completeTaskAction: vi.fn(),
  reopenTaskAction: vi.fn(),
  saveTaskAction: vi.fn(),
}));

import TaskPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const TASK_ID = "22222222-2222-4222-8222-222222222222";

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: TASK_ID,
    groupId: "11111111-1111-4111-8111-111111111111",
    title: "Sacar la basura",
    notes: "Bajar los dos cubos",
    power: 3,
    assigneeId: null,
    assigneeName: "",
    state: "pending" as const,
    recurrence: "daily" as const,
    keepAssignee: false,
    plannedOn: null,
    plannedTime: null,
    dueOn: null,
    dueTime: null,
    periodStart: "2026-12-07",
    periodEnd: "2026-12-07",
    repeatUntil: "2026-12-31",
    completedAt: null,
    createdAt: "2026-12-01T10:00:00.000000Z",
    ...overrides,
  };
}

function detail(overrides: Record<string, unknown> = {}) {
  return {
    task: task(),
    group: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Casa",
      kind: "group" as const,
      ownerId: "u-1",
      timezone: "Europe/Madrid",
      powerEnabled: true,
      powerPeriod: "infinite" as const,
      seasonNumber: 1,
      seasonStartedOn: "2026-12-01",
    },
    occurrences: [
      {
        id: "o-1",
        periodStart: "2026-11-25",
        periodEnd: "2026-12-01",
        outcome: "done" as const,
        completedAt: "2026-12-01T18:00:00.000000Z",
        completedByName: "Ana",
      },
      {
        id: "o-2",
        periodStart: "2026-11-18",
        periodEnd: "2026-11-24",
        outcome: "missed" as const,
        completedAt: null,
        completedByName: "",
      },
    ],
    ...overrides,
  };
}

async function render(): Promise<string> {
  return renderToStaticMarkup(
    await TaskPage({ params: Promise.resolve({ id: TASK_ID }) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoTaskDetail.mockResolvedValue(detail());
});

describe("/app/todo/[id]", () => {
  it("shows the task, its facts, notes, actions and history", async () => {
    const html = await render();

    expect(html).toContain("Sacar la basura");
    expect(html).toContain("Pending");
    expect(html).toContain("Unassigned");
    expect(html).toContain("Casa");
    expect(html).toContain("⚡ 3");
    expect(html).toContain("Daily · Until Dec 31, 2026 · Dec 7, 2026 → Dec 7, 2026");
    expect(html).toContain("Bajar los dos cubos");
    expect(html).toContain(
      "ACTIONS|claim=true|complete=false|reopen=false|release=false|delete=true|back=/app/todo/groups/11111111-1111-4111-8111-111111111111|Complete",
    );
    expect(html).toContain("EDIT|Edit|power=true|user=u-1");
    // The way out returns to the task's list, its origin, not to «My tasks».
    expect(html).toContain('href="/app/todo/groups/11111111-1111-4111-8111-111111111111"');
    expect(html).not.toContain('href="/app/todo/my"');
    expect(html).toContain("Nov 25, 2026 → Dec 1, 2026");
    expect(html).toContain("Done by Ana");
    expect(html).toContain("Not done");
  });

  it("lets the holder undo a completed task and hides the editor", async () => {
    mocks.loadTodoTaskDetail.mockResolvedValue(
      detail({
        task: task({ state: "done", assigneeId: "u-1", assigneeName: "Ana" }),
        occurrences: [],
      }),
    );

    const html = await render();

    expect(html).toContain("Done");
    expect(html).toContain(
      "ACTIONS|claim=false|complete=false|reopen=true|release=false|delete=true|back=/app/todo/groups/11111111-1111-4111-8111-111111111111|Complete",
    );
    expect(html).not.toContain("EDIT|");
    expect(html).not.toContain("History");
  });

  it("offers release and delete to the holder of a pending task", async () => {
    mocks.loadTodoTaskDetail.mockResolvedValue(
      detail({ task: task({ assigneeId: "u-1", assigneeName: "Ana" }) }),
    );

    const html = await render();

    expect(html).toContain("release=true");
    expect(html).toContain("delete=true");
    expect(html).toContain("complete=true");
  });

  it("answers a readable 404 for an unknown task", async () => {
    mocks.loadTodoTaskDetail.mockResolvedValue(null);

    await expect(TaskPage({ params: Promise.resolve({ id: TASK_ID }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("refuses a malformed id before reading anything", async () => {
    await expect(TaskPage({ params: Promise.resolve({ id: "not-a-uuid" }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(mocks.loadTodoTaskDetail).not.toHaveBeenCalled();
  });

  it("does not load the task without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(TaskPage({ params: Promise.resolve({ id: TASK_ID }) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.loadTodoTaskDetail).not.toHaveBeenCalled();
  });
});
