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
  releaseTodoTask: vi.fn(),
  deleteTodoTask: vi.fn(),
  updateTodoGroup: vi.fn(),
  deleteTodoGroup: vi.fn(),
  leaveTodoGroup: vi.fn(),
  addTodoMember: vi.fn(),
  removeTodoMember: vi.fn(),
  searchTodoCandidates: vi.fn(),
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
  releaseTodoTask: mocks.releaseTodoTask,
  deleteTodoTask: mocks.deleteTodoTask,
  updateTodoGroup: mocks.updateTodoGroup,
  deleteTodoGroup: mocks.deleteTodoGroup,
  leaveTodoGroup: mocks.leaveTodoGroup,
  addTodoMember: mocks.addTodoMember,
  removeTodoMember: mocks.removeTodoMember,
  searchTodoCandidates: mocks.searchTodoCandidates,
}));

import {
  addMemberAction,
  claimTaskAction,
  completeTaskAction,
  createListAction,
  deleteGroupAction,
  deleteTaskAction,
  leaveGroupAction,
  releaseTaskAction,
  removeMemberAction,
  reopenTaskAction,
  saveTaskAction,
  searchCandidatesAction,
  updateGroupAction,
  type GroupState,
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
const INITIAL_GROUP: GroupState = { status: "idle" };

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
      power: null,
      assigneeId: null,
      keepAssignee: false,
      recurrence: "none",
      repeatUntil: null,
      plannedOn: "2026-12-07",
      plannedTime: "09:30",
      dueOn: "2026-12-08",
      dueTime: "20:00",
    });
  });

  it("creates a task with its holder, power and the periodic holder switch", async () => {
    await expect(
      saveTaskAction(
        INITIAL_TASK,
        taskForm({
          recurrence: "weekly",
          repeat_until: "2026-12-31",
          power: "4",
          assignee: "22222222-2222-4222-8222-222222222222",
          keep_assignee: "on",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.createTodoTask).toHaveBeenCalledWith(
      USER,
      GROUP,
      expect.objectContaining({
        power: 4,
        assigneeId: TASK,
        keepAssignee: true,
        recurrence: "weekly",
      }),
    );
  });

  it("refuses a power outside 1–5 before reaching the use case", async () => {
    const state = await saveTaskAction(INITIAL_TASK, taskForm({ power: "9" }));

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.createTodoTask).not.toHaveBeenCalled();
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
        power: "2",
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
        power: 2,
        plannedOn: "2026-12-09",
        dueOn: "2026-12-10",
        dueTime: "18:00",
      }),
    );
    expect(mocks.createTodoTask).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("clears the power when the holder scores none", async () => {
    await saveTaskAction(INITIAL_TASK, taskForm({ task: TASK }));

    expect(mocks.updateTodoTask).toHaveBeenCalledWith(
      USER,
      TASK,
      expect.objectContaining({ power: null }),
    );
  });

  it("refuses a time without its day before reaching the use case", async () => {
    const state = await saveTaskAction(INITIAL_TASK, taskForm({ due_time: "20:00" }));

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.createTodoTask).not.toHaveBeenCalled();
  });
});

describe("createListAction", () => {
  it("creates the list with power off by default and refreshes the door", async () => {
    const data = new FormData();
    data.set("name", "Casa");

    const state = await createListAction(INITIAL_LIST, data);

    expect(state).toEqual({ status: "success" });
    expect(mocks.createTodoList).toHaveBeenCalledWith(USER, {
      name: "Casa",
      powerEnabled: false,
      powerPeriod: "infinite",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("creates a list that plays the power game with its season", async () => {
    const data = new FormData();
    data.set("name", "Casa");
    data.set("power_enabled", "on");
    data.set("power_period", "monthly");

    await createListAction(INITIAL_LIST, data);

    expect(mocks.createTodoList).toHaveBeenCalledWith(USER, {
      name: "Casa",
      powerEnabled: true,
      powerPeriod: "monthly",
    });
  });

  it("refuses an empty name", async () => {
    const data = new FormData();
    data.set("name", "   ");

    expect(await createListAction(INITIAL_LIST, data)).toEqual({ status: "error" });
    expect(mocks.createTodoList).not.toHaveBeenCalled();
  });
});

function groupForm(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("group", GROUP);
  data.set("name", "Casa");
  data.set("power_period", "infinite");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

describe("releaseTaskAction", () => {
  it("returns the task to the list and refreshes", async () => {
    const state = await releaseTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.releaseTodoTask).toHaveBeenCalledWith(USER, TASK);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not write in maintenance", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");

    expect(await releaseTaskAction(INITIAL_TASK, mutationForm())).toEqual({
      status: "error",
      failure: "maintenance",
    });
    expect(mocks.releaseTodoTask).not.toHaveBeenCalled();
  });
});

describe("deleteTaskAction", () => {
  it("deletes a task and returns to its list", async () => {
    const data = mutationForm();
    data.set("group", GROUP);

    await expect(deleteTaskAction(INITIAL_TASK, data)).rejects.toThrow(
      `NEXT_REDIRECT:/app/todo/groups/${GROUP}`,
    );
    expect(mocks.deleteTodoTask).toHaveBeenCalledWith(USER, TASK);
  });

  it("only refreshes when the delete did not name its list", async () => {
    const state = await deleteTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("names the domain's refusal instead of deleting", async () => {
    mocks.deleteTodoTask.mockRejectedValue(
      Object.assign(new Error("forbidden"), { code: "forbidden" }),
    );

    const state = await deleteTaskAction(INITIAL_TASK, mutationForm());

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("updateGroupAction", () => {
  it("renames the list and stores the power switch", async () => {
    const data = groupForm({ power_enabled: "on", power_period: "weekly" });

    const state = await updateGroupAction(INITIAL_GROUP, data);

    expect(state).toEqual({ status: "success" });
    expect(mocks.updateTodoGroup).toHaveBeenCalledWith(USER, GROUP, {
      name: "Casa",
      powerEnabled: true,
      powerPeriod: "weekly",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not write in maintenance", async () => {
    mocks.appWriteBlock.mockResolvedValue("rate_limited");

    expect(await updateGroupAction(INITIAL_GROUP, groupForm())).toEqual({
      status: "error",
      failure: "rate_limited",
    });
    expect(mocks.updateTodoGroup).not.toHaveBeenCalled();
  });
});

describe("deleteGroupAction and leaveGroupAction", () => {
  it("deletes the list and returns to the door", async () => {
    await expect(deleteGroupAction(INITIAL_GROUP, groupForm())).rejects.toThrow(
      "NEXT_REDIRECT:/app/todo",
    );
    expect(mocks.deleteTodoGroup).toHaveBeenCalledWith(USER, GROUP);
  });

  it("leaves the list and returns to the door", async () => {
    await expect(leaveGroupAction(INITIAL_GROUP, groupForm())).rejects.toThrow(
      "NEXT_REDIRECT:/app/todo",
    );
    expect(mocks.leaveTodoGroup).toHaveBeenCalledWith(USER, GROUP);
  });

  it("names the last-owner refusal instead of leaving", async () => {
    const { TodoDomainError } = await import("@027apps/todo/domain/errors.js");
    mocks.leaveTodoGroup.mockRejectedValue(
      new TodoDomainError("last_owner", "the owner cannot leave the group"),
    );

    const state = await leaveGroupAction(INITIAL_GROUP, groupForm());

    expect(state).toEqual({ status: "error", failure: "last_owner" });
  });
});

describe("member actions", () => {
  const USER_ID = "33333333-3333-4333-8333-333333333333";

  function memberForm(): FormData {
    const data = groupForm();
    data.set("user", USER_ID);
    return data;
  }

  it("adds a member and refreshes the members", async () => {
    const state = await addMemberAction(INITIAL_GROUP, memberForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.addTodoMember).toHaveBeenCalledWith(USER, GROUP, USER_ID);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("removes a member and refreshes the members", async () => {
    const state = await removeMemberAction(INITIAL_GROUP, memberForm());

    expect(state).toEqual({ status: "success" });
    expect(mocks.removeTodoMember).toHaveBeenCalledWith(USER, GROUP, USER_ID);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a malformed user without writing", async () => {
    const data = groupForm();
    data.set("user", "not-a-uuid");

    expect(await addMemberAction(INITIAL_GROUP, data)).toEqual({
      status: "error",
      failure: "failed",
    });
    expect(mocks.addTodoMember).not.toHaveBeenCalled();
  });
});

describe("searchCandidatesAction", () => {
  const USER_ID = "33333333-3333-4333-8333-333333333333";

  it("returns the people the owner can still add", async () => {
    mocks.searchTodoCandidates.mockResolvedValue([{ id: USER_ID, displayName: "Javier" }]);

    expect(await searchCandidatesAction(GROUP, "Ja")).toEqual({
      status: "ok",
      candidates: [{ id: USER_ID, displayName: "Javier" }],
    });
    expect(mocks.searchTodoCandidates).toHaveBeenCalledWith(USER, GROUP, "Ja");
  });

  it("does not ask for a fragment shorter than two letters", async () => {
    expect(await searchCandidatesAction(GROUP, " J ")).toEqual({ status: "invalid" });
    expect(mocks.searchTodoCandidates).not.toHaveBeenCalled();
  });

  it("names an owner-only search as denied", async () => {
    const { TodoDomainError } = await import("@027apps/todo/domain/errors.js");
    mocks.searchTodoCandidates.mockRejectedValue(
      new TodoDomainError("forbidden", "only the owner manages the group"),
    );

    expect(await searchCandidatesAction(GROUP, "Ja")).toEqual({ status: "denied" });
  });
});
