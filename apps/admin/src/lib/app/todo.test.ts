import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PanelUser } from "@/lib/panel-guard";

const mocks = vi.hoisted(() => ({
  settingsQuery: vi.fn(),
  transaction: vi.fn(),
  getGroup: vi.fn(),
  listRequests: vi.fn(),
  requestTask: vi.fn(),
  acceptRequest: vi.fn(),
  denyRequest: vi.fn(),
  listTasks: vi.fn(),
  powerBoard: vi.fn(),
  listSeasons: vi.fn(),
  getSeason: vi.fn(),
  closeSeason: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({ settingsDeps: { db: { query: mocks.settingsQuery } } }),
  runInTransaction: mocks.transaction,
}));

vi.mock("@027apps/todo/domain/groups.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/todo/domain/groups.js")>()),
  getGroup: mocks.getGroup,
}));

vi.mock("@027apps/todo/domain/requests.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/todo/domain/requests.js")>()),
  listRequests: mocks.listRequests,
  requestTask: mocks.requestTask,
  acceptRequest: mocks.acceptRequest,
  denyRequest: mocks.denyRequest,
}));

vi.mock("@027apps/todo/domain/tasks.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/todo/domain/tasks.js")>()),
  listTasks: mocks.listTasks,
}));

vi.mock("@027apps/todo/domain/power.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/todo/domain/power.js")>()),
  powerBoard: mocks.powerBoard,
  listSeasons: mocks.listSeasons,
  getSeason: mocks.getSeason,
  closeSeason: mocks.closeSeason,
}));

import { TodoDomainError } from "@027apps/todo/domain/errors.js";
import {
  acceptTodoRequest,
  closeTodoSeason,
  denyTodoRequest,
  loadTodoGroupDetail,
  loadTodoPower,
  loadTodoRequests,
  loadTodoSeason,
  loadTodoSeasons,
} from "./todo";

const USER: PanelUser = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user",
  locale: "en",
  theme: "system",
};
const CALLER = { userId: "u-1", role: "user" };
const GROUP = "11111111-1111-4111-8111-111111111111";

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

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.settingsQuery.mockResolvedValue({
    rows: [
      { key: "todo.default_power", value: 3 },
      { key: "todo.request_ttl_hours", value: 12 },
    ],
  });
  mocks.getGroup.mockResolvedValue(group());
  mocks.listRequests.mockResolvedValue([]);
});

describe("todoDeps", () => {
  it("reads the module's settings and offers the same transaction the door uses", async () => {
    await loadTodoRequests(USER, "incoming");

    expect(mocks.settingsQuery).toHaveBeenCalledTimes(1);
    expect(mocks.listRequests).toHaveBeenCalledWith(
      {
        db: { query: mocks.settingsQuery },
        withTransaction: mocks.transaction,
        defaultPower: 3,
        requestTtlHours: 12,
      },
      CALLER,
      "incoming",
    );
  });
});

describe("requests", () => {
  it("asks, accepts and denies through the module's use cases", async () => {
    await loadTodoRequests(USER, "outgoing");
    await acceptTodoRequest(USER, "r-1");
    await denyTodoRequest(USER, "r-2");

    expect(mocks.listRequests).toHaveBeenCalledWith(expect.anything(), CALLER, "outgoing");
    expect(mocks.acceptRequest).toHaveBeenCalledWith(expect.anything(), CALLER, "r-1");
    expect(mocks.denyRequest).toHaveBeenCalledWith(expect.anything(), CALLER, "r-2");
  });
});

describe("a list", () => {
  it("loads its tasks for the screen a request is asked from", async () => {
    mocks.listTasks.mockResolvedValue({ tasks: [{ id: "t-1" }], nextCursor: null });

    await expect(loadTodoGroupDetail(USER, GROUP)).resolves.toEqual({
      group: group(),
      tasks: [{ id: "t-1" }],
    });
    expect(mocks.listTasks).toHaveBeenCalledWith(expect.anything(), CALLER, GROUP, {
      state: "all",
      limit: 100,
    });
  });

  it("answers null for a list the caller does not belong to", async () => {
    mocks.getGroup.mockRejectedValue(new TodoDomainError("not_found", "group not found"));

    await expect(loadTodoGroupDetail(USER, GROUP)).resolves.toBeNull();
    await expect(loadTodoPower(USER, GROUP)).resolves.toBeNull();
    await expect(loadTodoSeasons(USER, GROUP)).resolves.toBeNull();
    await expect(loadTodoSeason(USER, GROUP, 1)).resolves.toBeNull();
  });
});

describe("power", () => {
  it("does not ask for a board when the list plays without power", async () => {
    mocks.getGroup.mockResolvedValue(group({ powerEnabled: false }));

    await expect(loadTodoPower(USER, GROUP)).resolves.toEqual({
      group: group({ powerEnabled: false }),
      board: null,
    });
    expect(mocks.powerBoard).not.toHaveBeenCalled();
  });

  it("closes the season with the caller and the same dependencies", async () => {
    mocks.closeSeason.mockResolvedValue({ seasonNumber: 3, rows: [] });

    await closeTodoSeason(USER, GROUP);

    expect(mocks.closeSeason).toHaveBeenCalledWith(expect.anything(), CALLER, GROUP);
  });
});
