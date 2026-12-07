import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadTodoLists: vi.fn(),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/todo", () => ({ loadTodoLists: mocks.loadTodoLists }));
vi.mock("@/components/app/todo/task-form", () => ({
  TaskForm: (props: {
    groups?: Array<{ id: string; name: string }>;
    groupId?: string;
    labels: { list: string; recurrence: string; repeatUntil: string };
  }) =>
    `FORM|${props.groups?.map((group) => group.name).join(",")}|${props.groupId}|${
      props.labels.list
    }|${props.labels.recurrence}|${props.labels.repeatUntil}`,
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

function list(id: string, name: string) {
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
  mocks.loadTodoLists.mockResolvedValue([]);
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
    mocks.loadTodoLists.mockResolvedValue([list("l-1", "Casa"), list("l-2", "Viaje")]);

    const html = await render("l-2");

    expect(html).toContain("FORM|Casa,Viaje|l-2|List|Recurrence|Repeat until");
  });

  it("falls back to the first list when the query names an unknown one", async () => {
    mocks.loadTodoLists.mockResolvedValue([list("l-1", "Casa")]);

    const html = await render("missing");

    expect(html).toContain("FORM|Casa|l-1");
  });

  it("does not load the lists without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(NewTaskPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.loadTodoLists).not.toHaveBeenCalled();
  });
});
