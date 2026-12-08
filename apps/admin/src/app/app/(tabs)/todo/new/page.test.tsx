import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoListsWithMembers: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({
  loadTodoListsWithMembers: mocks.loadTodoListsWithMembers,
}));
vi.mock("@/components/app/todo/task-form", () => ({
  emptyTask: () => ({
    title: "",
    notes: "",
    power: null,
    assigneeId: null,
    keepAssignee: false,
    recurrence: "none",
    repeatUntil: "",
    plannedOn: "",
    plannedTime: "",
    dueOn: "",
    dueTime: "",
  }),
  TaskForm: (props: {
    groups?: Array<{ id: string; name: string; powerEnabled: boolean; members: unknown[] }>;
    groupId?: string;
    userId?: string;
    labels: { list: string; recurrence: string; repeatUntil: string; power: string };
  }) =>
    `FORM|${props.groups
      ?.map((group) => `${group.name}:${group.powerEnabled}:${group.members.length}`)
      .join(",")}|${props.groupId}|${props.userId}|${props.labels.list}|${props.labels.recurrence}|${
      props.labels.repeatUntil
    }|${props.labels.power}`,
}));
vi.mock("@/app/app/todo/actions", () => ({ saveTaskAction: vi.fn() }));

import NewTaskPage from "./page";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};

function list(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name,
    kind: "group" as const,
    ownerId: "u-1",
    timezone: "Europe/Madrid",
    powerEnabled: false,
    powerPeriod: "infinite" as const,
    seasonNumber: 1,
    seasonStartedOn: "2026-12-01",
    memberCount: 1,
    pendingCount: 0,
    taskCount: 0,
    doneCount: 0,
    members: [{ userId: "u-1", displayName: "Ana", role: "owner" as const, joinedAt: "" }],
    ...overrides,
  };
}

async function render(group?: string): Promise<string> {
  return renderToStaticMarkup(
    await NewTaskPage({ searchParams: Promise.resolve(group === undefined ? {} : { group }) }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadTodoListsWithMembers.mockResolvedValue([]);
});

describe("/app/todo/new", () => {
  it("asks for a list before offering the form", async () => {
    const html = await render();

    expect(html).toContain("New task");
    expect(html).toContain("No lists yet.");
    expect(html).toContain("Create the first list to add tasks.");
    expect(html).not.toContain("FORM|");
  });

  it("renders the form for the chosen list", async () => {
    mocks.loadTodoListsWithMembers.mockResolvedValue([
      list("l-1", "Casa"),
      list("l-2", "Viaje", {
        powerEnabled: true,
        members: [
          { userId: "u-1", displayName: "Ana", role: "owner" as const, joinedAt: "" },
          { userId: "u-2", displayName: "Javier", role: "member" as const, joinedAt: "" },
        ],
      }),
    ]);

    const html = await render("l-2");

    expect(html).toContain("FORM|Casa:false:1,Viaje:true:2|l-2|u-1|List|Recurrence|Repeat until|Power");
  });

  it("falls back to the first list when the query names an unknown one", async () => {
    mocks.loadTodoListsWithMembers.mockResolvedValue([list("l-1", "Casa")]);

    const html = await render("missing");

    expect(html).toContain("FORM|Casa:false:1|l-1");
  });

  it("does not load the lists without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(NewTaskPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.loadTodoListsWithMembers).not.toHaveBeenCalled();
  });
});
