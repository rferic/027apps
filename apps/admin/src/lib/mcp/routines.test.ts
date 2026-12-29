import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import { routinesToolRegistry } from "./routines";

/**
 * Routines' MCP registry must cover the manifest exactly, validate the same
 * shapes as the API and run the route use cases with membership filtering,
 * idempotency and the shared error envelope.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const ROUTINE = "11111111-1111-4111-8111-111111111111";

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["routines:read", "routines:read_write"],
  roleCap: "user",
  userId: USER,
};

const serviceCaller: Extract<Caller, { kind: "service" }> = {
  kind: "service",
  keyId: "key-2",
  scopes: [],
  roleCap: "admin",
};

function context(caller: Caller = delegated) {
  return { caller, requestId: "req-1", moduleKey: "routines" };
}

const MANIFEST = validateManifest(
  JSON.parse(
    readFileSync(new URL("../../../../../packages/routines/manifest.json", import.meta.url), "utf8"),
  ),
);

const service = vi.hoisted(() => ({
  listRoutines: vi.fn(),
  todayOccurrences: vi.fn(),
  getRoutineDetail: vi.fn(),
  routineHistory: vi.fn(),
  createRoutine: vi.fn(),
  updateRoutine: vi.fn(),
  pauseRoutine: vi.fn(),
  resumeRoutine: vi.fn(),
  deleteRoutine: vi.fn(),
  resolveOccurrence: vi.fn(),
  correctOccurrence: vi.fn(),
  snoozeOccurrence: vi.fn(),
  dismissOccurrence: vi.fn(),
}));

const infra = vi.hoisted(() => ({
  db: { query: async () => ({ rows: [] }) } as {
    query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  },
}));

type IdemRecord = { endpoint: string; fingerprint: string; response?: unknown };
const idem = vi.hoisted(() => ({ records: new Map<string, IdemRecord>() }));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({ settingsDeps: { db: infra.db } }),
  runInTransaction: async (fn: (db: typeof infra.db) => Promise<unknown>) => fn(infra.db),
}));

vi.mock("@027apps/core/api/idempotency.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/core/api/idempotency.js")>();
  const keyOf = (scope: { callerKind: string; callerId: string; key: string }) =>
    `${scope.callerKind}:${scope.callerId}:${scope.key}`;
  return {
    ...actual,
    createPostgresIdempotencyStore: () => ({
      async claim(scope: { callerKind: string; callerId: string; endpoint: string; key: string }, fingerprint: string) {
        const key = keyOf(scope);
        const existing = idem.records.get(key);
        if (!existing) {
          idem.records.set(key, { endpoint: scope.endpoint, fingerprint });
          return { status: "claimed" };
        }
        if (existing.endpoint !== scope.endpoint) return { status: "conflict", reason: "endpoint_mismatch" };
        if (existing.fingerprint !== fingerprint) return { status: "conflict", reason: "payload_mismatch" };
        if (existing.response !== undefined) return { status: "replay", response: existing.response };
        return { status: "conflict", reason: "in_flight" };
      },
      async complete(
        scope: { callerKind: string; callerId: string; endpoint: string; key: string },
        fingerprint: string,
        response: unknown,
      ) {
        const existing = idem.records.get(keyOf(scope));
        if (existing && existing.fingerprint === fingerprint) existing.response = response;
      },
      async release(
        scope: { callerKind: string; callerId: string; endpoint: string; key: string },
        fingerprint: string,
      ) {
        const key = keyOf(scope);
        const existing = idem.records.get(key);
        if (existing && existing.fingerprint === fingerprint) idem.records.delete(key);
      },
    }),
  };
});

vi.mock("@027apps/routines/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/routines/service.js")>()),
  ...service,
}));

const routineDetail = {
  id: ROUTINE,
  title: "Medication",
  category: "medication",
  times: ["09:00", "21:00"],
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  startDate: "2026-04-01",
  endDate: null,
  tz: "Europe/Madrid",
  defaultAlarmMode: "full_screen",
  soundEnabled: true,
  vibrateEnabled: true,
  notes: "after breakfast",
  pausedAt: null,
  state: "active",
  participants: [],
  myPreference: { alarmMode: "inherit", courtesyPush: true },
  createdBy: USER,
  lastEditedBy: USER,
  lastEditedAt: "2026-04-12T07:00:00.000Z",
  createdAt: "2026-04-12T07:00:00.000Z",
  updatedAt: "2026-04-12T07:00:00.000Z",
  nextOccurrence: null,
  today: { total: 2, done: 0, skipped: 0, missed: 0, pending: 2 },
};

const occurrenceView = {
  routine_id: ROUTINE,
  title: "Medication",
  category: "medication",
  date: "2026-04-12",
  time: "09:00",
  scheduled_at: "2026-04-12T07:00:00.000Z",
  state: "done",
  occurrence_id: ROUTINE,
  resolved_by: USER,
  resolved_by_name: "Ana",
  resolved_at: "2026-04-12T07:05:00.000Z",
  my: { snooze_count: 0, snoozed_until: null, dismissed_at: null },
};

beforeEach(() => {
  vi.clearAllMocks();
  idem.records.clear();
  service.listRoutines.mockResolvedValue([routineDetail]);
  service.todayOccurrences.mockResolvedValue({ date: "2026-04-12", occurrences: [occurrenceView] });
  service.getRoutineDetail.mockResolvedValue(routineDetail);
  service.routineHistory.mockResolvedValue({ history: [], nextCursor: null });
  service.createRoutine.mockResolvedValue(routineDetail);
  service.updateRoutine.mockResolvedValue(routineDetail);
  service.pauseRoutine.mockResolvedValue({ ...routineDetail, state: "paused" });
  service.resumeRoutine.mockResolvedValue(routineDetail);
  service.deleteRoutine.mockResolvedValue({ deleted: true });
  service.resolveOccurrence.mockResolvedValue({ occurrence: occurrenceView });
  service.correctOccurrence.mockResolvedValue({ occurrence: occurrenceView });
});

describe("Routines MCP registry", () => {
  it("covers the manifest's mcp_tools exactly: three reads and five writes", () => {
    expect(Object.keys(routinesToolRegistry).sort()).toEqual(
      MANIFEST.mcp_tools.map((tool) => tool.name).sort(),
    );
    expect(MANIFEST.mcp_tools).toHaveLength(8);
    expect(MANIFEST.mcp_tools.filter((tool) => tool.kind === "read")).toHaveLength(3);
    expect(MANIFEST.mcp_tools.filter((tool) => tool.kind === "write")).toHaveLength(5);
  });

  it("advertises strict JSON objects and validates its arguments at the edge", () => {
    for (const [name, entry] of Object.entries(routinesToolRegistry)) {
      const schema = z.toJSONSchema(entry.schema, { io: "input", unrepresentable: "any" });
      expect(schema, name).toMatchObject({ type: "object", additionalProperties: false });
      expect(entry.schema.safeParse(undefined).success, name).toBe(false);
    }
    const create = routinesToolRegistry.routines_create!.schema;
    expect(
      create.safeParse({
        title: "Vitamin",
        times: ["09:00"],
        category: "medication",
        start_date: "2026-04-01",
      }).success,
    ).toBe(true);
    expect(
      create.safeParse({ title: "Vitamin", times: ["9:00"], category: "medication" }).success,
    ).toBe(false);
    expect(
      create.safeParse({ title: "Vitamin", times: [], category: "medication" }).success,
    ).toBe(false);
    expect(
      create.safeParse({ title: "Vitamin", times: ["09:00"], category: "custom" }).success,
    ).toBe(false);
    expect(
      create.safeParse({ title: "Vitamin", times: ["09:00"], category: "medication", extra: 1 })
        .success,
    ).toBe(false);

    const update = routinesToolRegistry.routines_update!.schema;
    expect(update.safeParse({ routine_id: ROUTINE, title: "New" }).success).toBe(true);
    expect(update.safeParse({ routine_id: ROUTINE, paused: true }).success).toBe(true);
    expect(update.safeParse({ routine_id: ROUTINE }).success).toBe(false);
    expect(update.safeParse({ routine_id: "not-a-uuid", title: "New" }).success).toBe(false);

    const mark = routinesToolRegistry.routines_mark!.schema;
    expect(
      mark.safeParse({ routine_id: ROUTINE, date: "2026-04-12", time: "09:00", state: "done" })
        .success,
    ).toBe(true);
    expect(
      mark.safeParse({ routine_id: ROUTINE, date: "2026-04-12", time: "09:00", state: "missed" })
        .success,
    ).toBe(false);
    expect(
      mark.safeParse({ routine_id: ROUTINE, date: "2026-04-12", time: "09:00", state: "bad" })
        .success,
    ).toBe(false);
  });

  it("refuses a service caller without a user identity", async () => {
    await expect(
      routinesToolRegistry.routines_list!.run({}, context(serviceCaller)),
    ).rejects.toMatchObject({ code: "insufficient_scope" });
  });

  it("lists routines and uses include_paused, today and history", async () => {
    await expect(
      routinesToolRegistry.routines_list!.run({ include_paused: false }, context()),
    ).resolves.toEqual({ routines: [routineDetail] });
    expect(service.listRoutines).toHaveBeenCalledWith(expect.anything(), USER, {
      includePaused: false,
    });

    await expect(routinesToolRegistry.routines_today!.run({}, context())).resolves.toEqual({
      date: "2026-04-12",
      occurrences: [occurrenceView],
    });
    expect(service.todayOccurrences).toHaveBeenCalledWith(expect.anything(), USER, {});

    await expect(
      routinesToolRegistry.routines_history!.run({ routine_id: ROUTINE, limit: 10 }, context()),
    ).resolves.toEqual({ history: [], nextCursor: null });
    expect(service.routineHistory).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE, {
      limit: 10,
    });
  });

  it("creates a routine mapping snake_case arguments and replays with idempotency_key", async () => {
    const args = {
      title: "Vitamin",
      times: ["09:00"],
      start_date: "2026-04-01",
      category: "medication",
      default_alarm_mode: "notification",
      sound_enabled: false,
      idempotency_key: "mcp-create-1",
    };
    const first = await routinesToolRegistry.routines_create!.run(args, context());
    expect(first).toEqual({ routine: routineDetail });
    expect(service.createRoutine).toHaveBeenCalledWith(expect.anything(), USER, {
      title: "Vitamin",
      times: ["09:00"],
      startDate: "2026-04-01",
      category: "medication",
      defaultAlarmMode: "notification",
      soundEnabled: false,
    });
    const second = await routinesToolRegistry.routines_create!.run(args, context());
    expect(second).toEqual(first);
    expect(service.createRoutine).toHaveBeenCalledTimes(1);
  });

  it("updates a routine and pauses or resumes through the paused flag", async () => {
    await routinesToolRegistry.routines_update!.run(
      { routine_id: ROUTINE, title: "Meds", end_date: null },
      context(),
    );
    expect(service.updateRoutine).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE, {
      title: "Meds",
      endDate: null,
    });

    await routinesToolRegistry.routines_update!.run(
      { routine_id: ROUTINE, paused: true, idempotency_key: "mcp-pause-1" },
      context(),
    );
    expect(service.pauseRoutine).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE);
    await routinesToolRegistry.routines_update!.run(
      { routine_id: ROUTINE, paused: true, idempotency_key: "mcp-pause-1" },
      context(),
    );
    expect(service.pauseRoutine).toHaveBeenCalledTimes(1);

    service.resumeRoutine.mockClear();
    await routinesToolRegistry.routines_update!.run(
      { routine_id: ROUTINE, paused: false },
      context(),
    );
    expect(service.resumeRoutine).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE);
  });

  it("marks, corrects and deletes through the same use cases", async () => {
    await expect(
      routinesToolRegistry.routines_mark!.run(
        { routine_id: ROUTINE, date: "2026-04-12", time: "09:00", state: "done" },
        context(),
      ),
    ).resolves.toEqual({ occurrence: occurrenceView });
    expect(service.resolveOccurrence).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ROUTINE,
      { date: "2026-04-12", time: "09:00", state: "done", marked_at: null },
    );

    await routinesToolRegistry.routines_correct!.run(
      {
        routine_id: ROUTINE,
        date: "2026-04-12",
        time: "09:00",
        state: "skipped",
        note: "mistake",
      },
      context(),
    );
    expect(service.correctOccurrence).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE, {
      date: "2026-04-12",
      time: "09:00",
      state: "skipped",
      note: "mistake",
    });

    await expect(
      routinesToolRegistry.routines_delete!.run({ routine_id: ROUTINE }, context()),
    ).resolves.toEqual({ deleted: true });
    expect(service.deleteRoutine).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE);
  });

  it("maps domain errors onto the shared envelope", async () => {
    service.resolveOccurrence.mockRejectedValue(
      new RoutinesDomainError("occurrence_closed", "closed", {
        state: "done",
        resolved_by: USER,
        resolved_at: "2026-04-12T07:05:00.000Z",
      }),
    );
    await expect(
      routinesToolRegistry.routines_mark!.run(
        { routine_id: ROUTINE, date: "2026-04-12", time: "09:00", state: "skipped" },
        context(),
      ),
    ).rejects.toMatchObject({
      code: "occurrence_closed",
      details: { state: "done", resolved_by: USER },
    });
  });
});
