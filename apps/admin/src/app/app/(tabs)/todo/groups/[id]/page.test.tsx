import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoGroupDetail: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({ loadTodoGroupDetail: mocks.loadTodoGroupDetail }));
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

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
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

async function render(id = GROUP): Promise<string> {
  return renderToStaticMarkup(await TodoGroupPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoGroupDetail.mockResolvedValue({ group: group(), tasks: [] });
});

describe("/app/todo/groups/[id]", () => {
  it("offers asking the holder for a task of somebody else", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue({
      group: group(),
      tasks: [task(), task({ id: "free", title: "Sacar la basura", assigneeId: null, assigneeName: "" })],
    });

    const html = await render();

    expect(html).toContain("Casa");
    expect(html).toContain("2 pending");
    expect(html).toContain("Reservar el parking");
    expect(html).toContain("ASK|22222222-2222-4222-8222-222222222222|Ask for it");
    expect(html).not.toContain("ASK|free|");
    expect(html).toContain(`href="/app/todo/groups/${GROUP}/power"`);
  });

  it("opens the live channel for this list only when the instance switch is on", async () => {
    live.enabled = true;
    const on = await render();
    expect(on).toContain(`LIVE|todo|${GROUP}|true`);

    live.enabled = false;
    const off = await render();
    expect(off).toContain(`LIVE|todo|${GROUP}|false`);
    live.enabled = true;
  });

  it("does not offer to ask for the caller's own task", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue({
      group: group(),
      tasks: [task({ assigneeId: "u-1", assigneeName: "Ana" })],
    });

    const html = await render();

    expect(html).toContain("Yours");
    expect(html).not.toContain("ASK|");
  });

  it("answers a readable 404 for a list the caller does not belong to", async () => {
    mocks.loadTodoGroupDetail.mockResolvedValue(null);

    await expect(TodoGroupPage({ params: Promise.resolve({ id: GROUP }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("refuses a malformed id before reading anything", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadTodoGroupDetail).not.toHaveBeenCalled();
  });
});
