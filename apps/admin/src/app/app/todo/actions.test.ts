import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  createTodoTask: vi.fn(),
  updateTodoTask: vi.fn(),
  completeTodoTask: vi.fn(),
  reopenTodoTask: vi.fn(),
  claimTodoTask: vi.fn(),
  createTodoList: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => mocks.redirect(url) }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/todo", () => ({
  createTodoTask: mocks.createTodoTask,
  updateTodoTask: mocks.updateTodoTask,
  completeTodoTask: mocks.completeTodoTask,
  reopenTodoTask: mocks.reopenTodoTask,
  claimTodoTask: mocks.claimTodoTask,
  createTodoList: mocks.createTodoList,
}));

import {
  claimTaskAction,
  completeTaskAction,
  createListAction,
  reopenTaskAction,
  saveTaskAction,
  type ListState,
  type TaskState,
} from "./actions";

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
const INITIAL_TASK: TaskState = { status: "idle" };
const INITIAL_LIST: ListState = { status: "idle" };

function taskForm(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("group", GROUP);
  data.set("title", "Sacar la basura");
  data.set("notes", "Bajar los dos cubos");
  data.set("recurrence", "none");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

function mutationForm(taskId = TASK): FormData {
  const data = new FormData();
  data.set("task", taskId);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.createTodoTask.mockResolvedValue({ id: TASK });
});

describe("completeTaskAction", () => {
  it("does not write while the instance is in maintenance", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");

    const state = await completeTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "error", failure: "maintenance" });
    expect(mocks.completeTodoTask).not.toHaveBeenCalled();
  });

  it("does not write once the member has spent the write budget", async () => {
    mocks.appWriteBlock.mockResolvedValue("rate_limited");

    const state = await completeTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "error", failure: "rate_limited" });
    expect(mocks.completeTodoTask).not.toHaveBeenCalled();
  });

  it("completes through the use case and refreshes the route", async () => {
    const state = await completeTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.completeTodoTask).toHaveBeenCalledWith(USER, TASK);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not create the next occurrence of a daily task", async () => {
    await completeTaskAction(INITIAL_TASK, mutationForm());

    // The period job opens the next day; the web must not duplicate the task.
    expect(mocks.completeTodoTask).toHaveBeenCalledTimes(1);
    expect(mocks.createTodoTask).not.toHaveBeenCalled();
    expect(mocks.updateTodoTask).not.toHaveBeenCalled();
  });

  it("reports a malformed id without touching the data", async () => {
    const state = await completeTaskAction(INITIAL_TASK, mutationForm("not-a-uuid"));

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.completeTodoTask).not.toHaveBeenCalled();
  });
});

describe("reopenTaskAction", () => {
  it("undoes the completion and refreshes the route", async () => {
    const state = await reopenTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.reopenTodoTask).toHaveBeenCalledWith(USER, TASK);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("claimTaskAction", () => {
  it("claims a free task", async () => {
    const state = await claimTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.claimTodoTask).toHaveBeenCalledWith(USER, TASK);
  });
});

describe("saveTaskAction", () => {
  it("creates a one-off task with its planned and due days", async () => {
    await expect(
      saveTaskAction(
        INITIAL_TASK,
        taskForm({
          planned_on: "2026-12-07",
          planned_time: "09:30",
          due_on: "2026-12-08",
          due_time: "20:00",
        }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/todo/${TASK}`);

    expect(mocks.createTodoTask).toHaveBeenCalledWith(USER, GROUP, {
      title: "Sacar la basura",
      notes: "Bajar los dos cubos",
      recurrence: "none",
      repeatUntil: null,
      plannedOn: "2026-12-07",
      plannedTime: "09:30",
      dueOn: "2026-12-08",
      dueTime: "20:00",
    });
  });

  it("creates a daily task with its end date and no days", async () => {
    await expect(
      saveTaskAction(
        INITIAL_TASK,
        taskForm({
          recurrence: "daily",
          repeat_until: "2026-12-31",
          planned_on: "2026-12-07",
          due_on: "2026-12-08",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.createTodoTask).toHaveBeenCalledWith(
      USER,
      GROUP,
      expect.objectContaining({
        recurrence: "daily",
        repeatUntil: "2026-12-31",
        plannedOn: null,
        dueOn: null,
      }),
    );
  });

  it("edits a task and refreshes instead of leaving the screen", async () => {
    const state = await saveTaskAction(
      INITIAL_TASK,
      taskForm({
        task: TASK,
        planned_on: "2026-12-09",
        due_on: "2026-12-10",
        due_time: "18:00",
      }),
    );

    expect(state).toEqual({ status: "success" });
    expect(mocks.updateTodoTask).toHaveBeenCalledWith(
      USER,
      TASK,
      expect.objectContaining({
        title: "Sacar la basura",
        plannedOn: "2026-12-09",
        dueOn: "2026-12-10",
        dueTime: "18:00",
      }),
    );
    expect(mocks.createTodoTask).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a time without its day before reaching the use case", async () => {
    const state = await saveTaskAction(INITIAL_TASK, taskForm({ due_time: "20:00" }));

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.createTodoTask).not.toHaveBeenCalled();
  });
});

describe("createListAction", () => {
  it("creates the list and refreshes the door", async () => {
    const data = new FormData();
    data.set("name", "Casa");

    const state = await createListAction(INITIAL_LIST, data);

    expect(state).toEqual({ status: "success" });
    expect(mocks.createTodoList).toHaveBeenCalledWith(USER, "Casa");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses an empty name", async () => {
    const data = new FormData();
    data.set("name", "   ");

    expect(await createListAction(INITIAL_LIST, data)).toEqual({ status: "error" });
    expect(mocks.createTodoList).not.toHaveBeenCalled();
  });
});
