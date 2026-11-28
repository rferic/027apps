import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePathMock = vi.fn();
const panelDeleteTaskMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidatePathMock(path),
}));
vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (min: string) => requirePanelMock(min),
}));
vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({ settingsDeps: { db: {} } }),
}));
vi.mock("@027apps/todo/domain/categories.js", () => ({
  CATEGORY_COLORS: ["teal", "indigo", "violet"],
  deleteCategory: vi.fn(),
  saveCategory: vi.fn(),
}));
vi.mock("@027apps/todo/domain/panel.js", () => ({
  panelDeleteTask: (...args: unknown[]) => panelDeleteTaskMock(...args),
}));

import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import { deleteTaskAction } from "./todo-actions";

const TASK = "22222222-2222-4222-8222-222222222222";
const GROUP = "11111111-1111-4111-8111-111111111111";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  requirePanelMock.mockResolvedValue({ user: { id: "admin-1", role: "admin" } });
});

describe("todo panel delete action", () => {
  it("deletes a pending task and returns to the list", async () => {
    panelDeleteTaskMock.mockResolvedValue(undefined);

    await expect(deleteTaskAction(form({ task: TASK }))).rejects.toThrow(
      "REDIRECT:/panel/todo?ok=deleted",
    );
    expect(panelDeleteTaskMock).toHaveBeenCalledWith({ db: {} }, { userId: "admin-1", role: "admin" }, TASK);
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/todo");
  });

  it("keeps the selected group and page after deleting", async () => {
    panelDeleteTaskMock.mockResolvedValue(undefined);

    await expect(
      deleteTaskAction(form({ task: TASK, group: GROUP, page: "2" })),
    ).rejects.toThrow(`REDIRECT:/panel/todo?group=${GROUP}&page=2&ok=deleted`);
  });

  it("refuses a caller the panel gate denied", async () => {
    requirePanelMock.mockResolvedValue({ denied: true, user: { id: "user-1", role: "user" } });

    await expect(deleteTaskAction(form({ task: TASK }))).rejects.toThrow(
      "REDIRECT:/panel/todo?error=forbidden",
    );
    expect(panelDeleteTaskMock).not.toHaveBeenCalled();
  });

  it("maps a completed task to task_done instead of a stack trace", async () => {
    panelDeleteTaskMock.mockRejectedValue(
      new TodoDomainError("task_done", "a completed task cannot be deleted"),
    );

    await expect(deleteTaskAction(form({ task: TASK }))).rejects.toThrow(
      "REDIRECT:/panel/todo?error=task_done",
    );
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("maps an unknown task to not_found", async () => {
    panelDeleteTaskMock.mockRejectedValue(new TodoDomainError("not_found", "task not found"));

    await expect(deleteTaskAction(form({ task: TASK }))).rejects.toThrow(
      "REDIRECT:/panel/todo?error=not_found",
    );
  });

  it("maps anything unexpected to the generic failure", async () => {
    panelDeleteTaskMock.mockRejectedValue(new Error("database is down"));

    await expect(deleteTaskAction(form({ task: TASK }))).rejects.toThrow(
      "REDIRECT:/panel/todo?error=failed",
    );
  });

  it("refuses a form without a task without calling the domain", async () => {
    await expect(deleteTaskAction(form({}))).rejects.toThrow(
      "REDIRECT:/panel/todo?error=validation",
    );
    expect(panelDeleteTaskMock).not.toHaveBeenCalled();
  });
});
