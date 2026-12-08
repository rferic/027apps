import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * The registry is the manifest's other half: every declared tool has an entry,
 * no entry is orphaned, and each entry runs the same use case as its REST route.
 * These tests compare both paths call-for-call, so a route that grows logic the
 * tool does not share fails here.
 */

const mocks = vi.hoisted(() => ({
  caller: {} as unknown,
  getInfra: vi.fn(),
  listGroups: vi.fn(),
  createTask: vi.fn(),
  withIdempotency: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: mocks.getInfra,
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/todo/domain/groups.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/todo/domain/groups.js")>()),
  listGroups: mocks.listGroups,
}));

vi.mock("@027apps/todo/domain/tasks.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/todo/domain/tasks.js")>()),
  createTask: mocks.createTask,
}));

vi.mock("@027apps/todo/domain/idempotency.js", () => ({
  withIdempotency: mocks.withIdempotency,
}));

import { notnowToolRegistry } from "./notnow";
import { GET as listGroupsRoute } from "@/app/api/v1/notnow/groups/route";
import { POST as createTaskRoute } from "@/app/api/v1/notnow/groups/[id]/tasks/route";

const MANIFEST = fileURLToPath(
  new URL("../../../../../packages/todo/manifest.json", import.meta.url),
);

const USER = "33333333-3333-4333-8333-333333333333";
const GROUP = "11111111-1111-4111-8111-111111111111";

const session: Caller = { kind: "session", userId: USER, role: "user" };
const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["groups:read", "groups:write", "tasks:read", "tasks:write"],
  roleCap: "user",
  userId: USER,
};

function declaredTools(): string[] {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    mcp_tools: { name: string }[];
  };
  return manifest.mcp_tools.map((tool) => tool.name).sort();
}

function infra() {
  return {
    auth: async () => mocks.caller,
    deps: {
      moduleScopes: async () => ["groups:read", "groups:write", "tasks:read", "tasks:write"],
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  };
}

function request(url: string, init?: RequestInit): Request {
  return new Request(`http://localhost${url}`, init);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.caller = session;
  mocks.getInfra.mockResolvedValue(infra());
  mocks.listGroups.mockResolvedValue([{ id: GROUP }]);
  mocks.createTask.mockResolvedValue({ id: "22222222-2222-4222-8222-222222222222" });
  mocks.withIdempotency.mockImplementation(
    async (
      _deps: unknown,
      _caller: unknown,
      _key: unknown,
      write: (scoped: unknown) => Promise<unknown>,
    ) => write({}),
  );
});

describe("notnowToolRegistry coverage", () => {
  it("maps exactly the tools the manifest declares", () => {
    const registry = Object.keys(notnowToolRegistry).sort();
    expect(registry).toEqual(declaredTools());
  });

  it("has no entry the manifest does not declare", () => {
    const declared = new Set(declaredTools());
    expect(Object.keys(notnowToolRegistry).filter((name) => !declared.has(name))).toEqual([]);
  });

  it("has an entry for every declared tool", () => {
    const registry = new Set(Object.keys(notnowToolRegistry));
    expect(declaredTools().filter((name) => !registry.has(name))).toEqual([]);
  });
});

describe("composed tool schemas keep the route's zod rules", () => {
  const task = notnowToolRegistry.notnow_update_task!.schema;
  const createTask = notnowToolRegistry.notnow_create_task!.schema;
  const createGroup = notnowToolRegistry.notnow_create_group!.schema;

  it("update_task still refuses a patch with nothing to update", () => {
    expect(task.safeParse({ task_id: USER }).success).toBe(false);
    expect(task.safeParse({ task_id: USER, title: "Pintar la valla" }).success).toBe(true);
  });

  it("create_task still refuses a time with no day", () => {
    const base = { group_id: GROUP, idempotency_key: "key-1", title: "Llamar" };
    expect(createTask.safeParse({ ...base, planned_time: "18:00" }).success).toBe(false);
    expect(createTask.safeParse({ ...base, planned_on: "2026-12-03", planned_time: "18:00" }).success).toBe(true);
  });

  it("create_group still refuses an unknown field", () => {
    expect(createGroup.safeParse({ name: "Casa", nope: true }).success).toBe(false);
  });

  it("every entry advertises a json schema", () => {
    for (const [name, tool] of Object.entries(notnowToolRegistry)) {
      const json = z.toJSONSchema(tool.schema, { io: "input", unrepresentable: "any" });
      expect(json, name).toMatchObject({ type: "object" });
    }
  });
});

describe("registry tool parity with the REST route", () => {
  it("notnow_list_groups reads exactly like GET /groups", async () => {
    const response = await listGroupsRoute(request("/api/v1/notnow/groups"));
    const rest = await response.json();

    const tool = await notnowToolRegistry.notnow_list_groups!.run(
      {},
      { caller: delegated, requestId: "req-1", moduleKey: "todo" },
    );

    expect(tool).toEqual(rest);
    expect(mocks.listGroups).toHaveBeenCalledTimes(2);
    expect(mocks.listGroups.mock.calls[0]![1]).toEqual(mocks.listGroups.mock.calls[1]![1]);
    expect(mocks.listGroups.mock.calls[0]![1]).toEqual({ userId: USER, role: "user" });
  });

  it("notnow_list_groups accepts an omitted arguments object", async () => {
    const result = await notnowToolRegistry.notnow_list_groups!.run(undefined, {
      caller: delegated,
      requestId: "req-1",
      moduleKey: "todo",
    });
    expect(result).toEqual({ groups: [{ id: GROUP }] });
  });

  it("notnow_create_task writes exactly like POST /groups/{id}/tasks", async () => {
    const body = { title: "Pintar la valla", due_on: "2026-02-28" };
    const response = await createTaskRoute(
      request(`/api/v1/notnow/groups/${GROUP}/tasks`, {
        method: "POST",
        headers: { "idempotency-key": "key-1" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: GROUP }) },
    );
    const rest = await response.json();

    const tool = await notnowToolRegistry.notnow_create_task!.run(
      { ...body, group_id: GROUP, idempotency_key: "key-1" },
      { caller: delegated, requestId: "req-1", moduleKey: "todo" },
    );

    expect(tool).toEqual(rest);
    expect(mocks.createTask).toHaveBeenCalledTimes(2);
    // Same group, same caller and the same domain input from both paths.
    expect(mocks.createTask.mock.calls[0]!.slice(1)).toEqual(
      mocks.createTask.mock.calls[1]!.slice(1),
    );
    expect(mocks.createTask.mock.calls[0]![3]).toMatchObject({
      title: "Pintar la valla",
      dueOn: "2026-02-28",
    });
    // The idempotency contract is the same on both paths.
    expect(mocks.withIdempotency.mock.calls[0]![2]).toEqual(
      mocks.withIdempotency.mock.calls[1]![2],
    );
    expect(mocks.withIdempotency.mock.calls[0]![2]).toEqual({
      key: "key-1",
      endpoint: `POST /groups/${GROUP}/tasks`,
    });
  });
});
