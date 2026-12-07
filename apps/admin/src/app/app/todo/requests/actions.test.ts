import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  requestTodoTask: vi.fn(),
  acceptTodoRequest: vi.fn(),
  denyTodoRequest: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/todo", () => ({
  requestTodoTask: mocks.requestTodoTask,
  acceptTodoRequest: mocks.acceptTodoRequest,
  denyTodoRequest: mocks.denyTodoRequest,
}));

import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import {
  acceptRequestAction,
  denyRequestAction,
  requestTaskAction,
  type RequestState,
} from "./actions";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const TASK = "22222222-2222-4222-8222-222222222222";
const REQUEST = "33333333-3333-4333-8333-333333333333";
const INITIAL: RequestState = { status: "idle" };

function form(field: string, id: string): FormData {
  const data = new FormData();
  data.set(field, id);
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
});

describe("requestTaskAction", () => {
  it("asks the holder through the use case and refreshes the screen", async () => {
    const state = await requestTaskAction(INITIAL, form("task", TASK));

    expect(state).toEqual({ status: "success" });
    expect(mocks.requestTodoTask).toHaveBeenCalledWith(USER, TASK);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports the one open request per task instead of asking twice", async () => {
    mocks.requestTodoTask.mockRejectedValue(
      new TodoDomainError("request_exists", "somebody already asked"),
    );

    expect(await requestTaskAction(INITIAL, form("task", TASK))).toEqual({
      status: "error",
      failure: "exists",
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("refuses a malformed id before reaching the use case", async () => {
    const state = await requestTaskAction(INITIAL, form("task", "not-a-uuid"));

    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.requestTodoTask).not.toHaveBeenCalled();
  });
});

describe("acceptRequestAction", () => {
  it("accepts through the use case, which assigns the task, and refreshes", async () => {
    const state = await acceptRequestAction(INITIAL, form("request", REQUEST));

    expect(state).toEqual({ status: "success" });
    expect(mocks.acceptTodoRequest).toHaveBeenCalledWith(USER, REQUEST);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("explains a request that is no longer open", async () => {
    mocks.acceptTodoRequest.mockRejectedValue(
      new TodoDomainError("request_expired", "the request is no longer open"),
    );

    expect(await acceptRequestAction(INITIAL, form("request", REQUEST))).toEqual({
      status: "error",
      failure: "expired",
    });
  });

  it("refuses somebody who is not the holder", async () => {
    mocks.acceptTodoRequest.mockRejectedValue(
      new TodoDomainError("not_assignee", "only the holder answers"),
    );

    expect(await acceptRequestAction(INITIAL, form("request", REQUEST))).toEqual({
      status: "error",
      failure: "not_assignee",
    });
  });
});

describe("denyRequestAction", () => {
  it("denies without accepting: the task keeps its holder", async () => {
    const state = await denyRequestAction(INITIAL, form("request", REQUEST));

    expect(state).toEqual({ status: "success" });
    expect(mocks.denyTodoRequest).toHaveBeenCalledWith(USER, REQUEST);
    expect(mocks.acceptTodoRequest).not.toHaveBeenCalled();
    expect(mocks.requestTodoTask).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
