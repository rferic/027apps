import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadMyTasks: vi.fn(),
  loadProfileTimezone: vi.fn(),
  locale: { current: "en" as "en" | "es" },
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => mocks.locale.current }));
vi.mock("@/lib/app/todo", () => ({
  loadMyTasks: mocks.loadMyTasks,
  loadProfileTimezone: mocks.loadProfileTimezone,
}));
vi.mock("@/components/app/todo/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("@/components/app/todo/show-done-toggle", () => ({
  ShowDoneToggle: (props: { checked: boolean; label: string }) =>
    `${props.label}:${props.checked}`,
}));
vi.mock("@/components/app/todo/task-card", () => ({
  TaskCard: (props: {
    row: {
      title: string;
      tags: Array<{ text: string; tone?: string }>;
      canComplete: boolean;
      canReopen: boolean;
    };
  }) =>
    `${props.row.title}|${props.row.tags
      .map((tag) => `${tag.text}${tag.tone ? ` (${tag.tone})` : ""}`)
      .join(" / ")}|complete=${props.row.canComplete}|reopen=${props.row.canReopen}`,
}));
vi.mock("@/app/app/todo/actions", () => ({
  completeTaskAction: vi.fn(),
  reopenTaskAction: vi.fn(),
}));

import MyTasksPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    groupId: "11111111-1111-4111-8111-111111111111",
    groupName: "Casa",
    title: "Sacar la basura",
    notes: null,
    power: 3,
    assigneeId: "u-1",
    assigneeName: "Ana",
    state: "pending" as const,
    recurrence: "none" as const,
    keepAssignee: false,
    plannedOn: null,
    plannedTime: null,
    dueOn: "2026-12-07",
    dueTime: "20:00",
    periodStart: null,
    periodEnd: null,
    repeatUntil: null,
    completedAt: null,
    createdAt: "2026-12-01T10:00:00.000000Z",
    ...overrides,
  };
}

async function render(done?: string): Promise<string> {
  return renderToStaticMarkup(
    await MyTasksPage({ searchParams: Promise.resolve(done === undefined ? {} : { done }) }),
  );
}

beforeEach(() => {
  mocks.requireAppSession.mockReset();
  mocks.loadMyTasks.mockReset();
  mocks.loadProfileTimezone.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.locale.current = "en";
  mocks.loadMyTasks.mockResolvedValue([]);
  mocks.loadProfileTimezone.mockResolvedValue("Europe/Madrid");
});

describe("/app/todo/my", () => {
  it("shows the pending tasks with the deadline in the request language", async () => {
    mocks.loadMyTasks.mockResolvedValue([task()]);

    const html = await render();

    expect(html).toContain("Show done:false");
    expect(html).toContain("Sacar la basura");
    expect(html).toContain("⚡ 3");
    expect(html).toContain("Dec 7, 2026 · 20:00");
    // The app does not paint the holder of a task in «My tasks»: every row is
    // the caller's, so «Yours» would repeat the same word on every card.
    expect(html).not.toContain("Yours");
    expect(html).toContain("complete=true");
    expect(html).toContain("reopen=false");
  });

  it("writes the same deadline in Spanish", async () => {
    mocks.locale.current = "es";
    mocks.loadMyTasks.mockResolvedValue([task({ dueTime: null })]);

    const html = await render();

    expect(html).toContain("7 dic 2026");
  });

  it("paints the planned day and the deadline as two chips", async () => {
    mocks.loadMyTasks.mockResolvedValue([
      task({ plannedOn: "2026-12-06", plannedTime: "09:30" }),
    ]);

    const html = await render();

    expect(html).toContain("Planned for Dec 6, 2026 · 09:30");
    expect(html).toContain("Due: Dec 7, 2026 · 20:00");
  });

  it("colours a deadline red in the profile's zone, since this list spans lists", async () => {
    mocks.loadMyTasks.mockResolvedValue([
      task({ id: "t-past", title: "Vieja", dueOn: "2020-01-01", dueTime: "10:00" }),
      task({ id: "t-future", title: "Futura", dueOn: "2999-01-01", dueTime: "10:00" }),
    ]);

    const html = await render();

    expect(html).toContain("Due: Jan 1, 2020 · 10:00 (bad)");
    expect(html).toContain("Due: Jan 1, 2999 · 10:00");
    expect(html).not.toContain("Due: Jan 1, 2999 · 10:00 (bad)");
    expect(mocks.loadProfileTimezone).toHaveBeenCalledWith("u-1");
  });

  it("hides the done tasks until «Show done» is on", async () => {
    mocks.loadMyTasks.mockResolvedValue([
      task(),
      task({ id: "t-done", title: "Tarea hecha", state: "done" }),
    ]);

    const hidden = await render();
    expect(hidden).toContain("Show done:false");
    expect(hidden).not.toContain("Tarea hecha");

    const shown = await render("1");
    expect(shown).toContain("Show done:true");
    expect(shown).toContain("Tarea hecha");
    expect(shown).toContain("reopen=true");
  });

  it("explains an empty list of assignments", async () => {
    const html = await render();

    expect(html).toContain("No tasks assigned to you yet.");
  });

  it("explains that only the finished ones remain", async () => {
    mocks.loadMyTasks.mockResolvedValue([task({ state: "done" })]);

    const html = await render();

    expect(html).toContain("No pending tasks. Turn on “Show done” to see the finished ones.");
  });

  it("does not load the tasks without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(
      MyTasksPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadMyTasks).not.toHaveBeenCalled();
  });
});
