import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PanelUser } from "@/lib/panel-guard";

const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  sql: [] as string[],
  params: [] as unknown[][],
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    settingsDeps: {
      db: {
        query: async (sql: string, params: unknown[] = []) => {
          db.sql.push(sql);
          db.params.push(params);
          return { rows: db.rows };
        },
      },
    },
  }),
}));

const owe = vi.hoisted(() => ({ loadOweGroup: vi.fn() }));
vi.mock("@/lib/app/owe-no", () => ({ loadOweGroup: owe.loadOweGroup }));

const todo = vi.hoisted(() => ({ canReadTodoList: vi.fn() }));
vi.mock("@/lib/app/todo", () => ({ canReadTodoList: todo.canReadTodoList }));

import {
  loadLiveMarker,
  loadLiveScreenAccess,
  loadLiveUpdatesEnabled,
} from "./live-updates";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
} satisfies PanelUser;

const GROUP = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  db.rows = [];
  db.sql = [];
  db.params = [];
  owe.loadOweGroup.mockReset();
  todo.canReadTodoList.mockReset();
});

describe("loadLiveUpdatesEnabled", () => {
  it("reads the instance switch and treats a missing row as off", async () => {
    db.rows = [{ value: true }];
    await expect(loadLiveUpdatesEnabled()).resolves.toBe(true);

    db.rows = [{ value: false }];
    await expect(loadLiveUpdatesEnabled()).resolves.toBe(false);

    db.rows = [];
    await expect(loadLiveUpdatesEnabled()).resolves.toBe(false);
  });
});

describe("loadLiveScreenAccess", () => {
  it("uses the OweNo membership check for a group", async () => {
    owe.loadOweGroup.mockResolvedValue({ id: GROUP });

    await expect(loadLiveScreenAccess(USER, "owe-no", GROUP)).resolves.toBe(true);
    expect(owe.loadOweGroup).toHaveBeenCalledWith(USER.id, GROUP);

    owe.loadOweGroup.mockResolvedValue(null);
    await expect(loadLiveScreenAccess(USER, "owe-no", GROUP)).resolves.toBe(false);
  });

  it("uses the NotNow membership check for a list", async () => {
    todo.canReadTodoList.mockResolvedValue(true);
    await expect(loadLiveScreenAccess(USER, "todo", GROUP)).resolves.toBe(true);
    expect(todo.canReadTodoList).toHaveBeenCalledWith(USER, GROUP);
  });
});

describe("loadLiveMarker", () => {
  it("reads a cheap marker of the OweNo group, deletions included", async () => {
    db.rows = [{ marker: "2026-12-07 10:00:00+00|3" }];

    await expect(loadLiveMarker("owe-no", GROUP)).resolves.toBe("2026-12-07 10:00:00+00|3");
    expect(db.sql[0]).toContain("module_owe_no.owe_no_movements");
    expect(db.sql[0]).toContain("deleted_at");
    expect(db.params[0]).toEqual([GROUP]);
  });

  it("reads a cheap marker of the NotNow list", async () => {
    db.rows = [{ marker: "2026-12-07 10:00:00+00|1" }];

    await expect(loadLiveMarker("todo", GROUP)).resolves.toBe("2026-12-07 10:00:00+00|1");
    expect(db.sql[0]).toContain("module_todo.todo_tasks");
    expect(db.sql[0]).toContain("module_todo.todo_requests");
    expect(db.params[0]).toEqual([GROUP]);
  });

  it("answers an empty revision instead of failing when the row is absent", async () => {
    db.rows = [];
    await expect(loadLiveMarker("todo", GROUP)).resolves.toBe("");
  });
});
