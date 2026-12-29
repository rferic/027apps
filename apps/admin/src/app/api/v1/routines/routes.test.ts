import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { RoutinesDomainError, type RoutinesDomainErrorCode } from "@027apps/routines/domain/errors.js";
import { GET as listRoute, POST as createRoute } from "./route";
import { GET as todayRoute } from "./today/route";
import { GET as categoriesRoute } from "./categories/route";
import { GET as candidatesRoute } from "./participant-candidates/route";
import { DELETE as deleteRoute, GET as detailRoute, PATCH as patchRoute } from "./[id]/route";
import { GET as historyRoute } from "./[id]/history/route";
import { GET as occurrencesRoute } from "./[id]/occurrences/route";
import { POST as pauseRoute } from "./[id]/pause/route";
import { POST as resumeRoute } from "./[id]/resume/route";
import { POST as addParticipantRoute } from "./[id]/participants/route";
import { DELETE as removeParticipantRoute } from "./[id]/participants/[userId]/route";
import { POST as leaveRoute } from "./[id]/leave/route";
import { PUT as preferencesRoute } from "./[id]/preferences/route";
import { POST as resolveRoute } from "./[id]/occurrences/resolve/route";
import { POST as correctRoute } from "./[id]/occurrences/correct/route";
import { POST as snoozeRoute } from "./[id]/occurrences/snooze/route";
import { POST as dismissRoute } from "./[id]/occurrences/dismiss/route";

/**
 * The Routines REST surface, pinned through the real route handlers: module
 * scopes, zod validation, the ADR 0007 envelope, idempotent writes, membership
 * errors and the verify/role codes of spec §9.1.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const ROUTINE = "11111111-1111-4111-8111-111111111111";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const service = vi.hoisted(() => ({
  listRoutines: vi.fn(),
  todayOccurrences: vi.fn(),
  getRoutineDetail: vi.fn(),
  routineHistory: vi.fn(),
  routineOccurrencesRange: vi.fn(),
  participantCandidates: vi.fn(),
  createRoutine: vi.fn(),
  updateRoutine: vi.fn(),
  deleteRoutine: vi.fn(),
  pauseRoutine: vi.fn(),
  resumeRoutine: vi.fn(),
  addParticipant: vi.fn(),
  removeParticipant: vi.fn(),
  leaveRoutine: vi.fn(),
  setPreferences: vi.fn(),
  resolveOccurrence: vi.fn(),
  correctOccurrence: vi.fn(),
  snoozeOccurrence: vi.fn(),
  dismissOccurrence: vi.fn(),
}));

type Db = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  db: { query: async () => ({ rows: [] }) } as Db,
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: infra.db },
  }),
  runInTransaction: async (fn: (db: Db) => Promise<unknown>) => fn(infra.db),
}));

vi.mock("@027apps/routines/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/routines/service.js")>()),
  ...service,
}));

type IdemRow = {
  endpoint: string;
  request_hash: string;
  status: string;
  response: unknown;
};

function idemKey(params: unknown[]): string {
  return `${String(params[1])}:${String(params[2])}`;
}

function idempotencyDb(): Db {
  const rows = new Map<string, IdemRow>();
  return {
    // eslint-disable-next-line complexity -- mirrors the idempotency SQL adapter in tests
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("INSERT INTO public.api_idempotency")) {
        const id = idemKey(params);
        if (rows.has(id)) return { rows: [] };
        rows.set(id, {
          endpoint: String(params[3]),
          request_hash: String(params[4]),
          status: "pending",
          response: null,
        });
        return { rows: [{ key: params[2] }] };
      }
      if (sql.includes("SELECT endpoint, request_hash, status, response")) {
        const row = rows.get(idemKey(params));
        return { rows: row ? [row] : [] };
      }
      if (sql.includes("UPDATE public.api_idempotency") && sql.includes("status = 'completed'")) {
        const row = rows.get(idemKey(params));
        if (row && row.request_hash === String(params[3]) && row.status === "pending") {
          row.status = "completed";
          row.response = JSON.parse(String(params[4])) as unknown;
        }
        return { rows: [] };
      }
      if (sql.includes("DELETE FROM public.api_idempotency")) {
        if (params.length >= 4) {
          const id = idemKey(params);
          const row = rows.get(id);
          if (row && row.request_hash === String(params[3]) && row.status === "pending") {
            rows.delete(id);
          }
        }
        return { rows: [] };
      }
      return { rows: [] };
    },
  };
}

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
  participants: [
    {
      userId: USER,
      displayName: "Ana",
      isCreator: true,
      alarmMode: "inherit",
      courtesyPush: true,
    },
  ],
  myPreference: { alarmMode: "inherit", courtesyPush: true },
  createdBy: USER,
  lastEditedBy: USER,
  lastEditedAt: "2026-04-12T07:00:00.000Z",
  createdAt: "2026-04-12T07:00:00.000Z",
  updatedAt: "2026-04-12T07:00:00.000Z",
  nextOccurrence: {
    date: "2026-04-12",
    time: "21:00",
    scheduledAt: "2026-04-12T19:00:00.000Z",
  },
  today: { total: 2, done: 0, skipped: 0, missed: 0, pending: 2 },
};

const occurrence = {
  routine_id: ROUTINE,
  title: "Medication",
  category: "medication",
  date: "2026-04-12",
  time: "09:00",
  scheduled_at: "2026-04-12T07:00:00.000Z",
  state: "pending",
  occurrence_id: null,
  resolved_by: null,
  resolved_by_name: null,
  resolved_at: null,
  my: { snooze_count: 0, snoozed_until: null, dismissed_at: null },
};

function params(id = ROUTINE, extra: Record<string, string> = {}) {
  return { params: Promise.resolve({ id, ...extra }) };
}

function request(url: string, init?: RequestInit): Request {
  return new Request(`http://localhost${url}`, init);
}

function jsonRequest(
  url: string,
  method: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return request(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const validBody = {
  title: "Medication",
  times: ["09:00"],
  category: "medication",
};

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["routines:read", "routines:read_write"];
  infra.db = idempotencyDb();
  service.listRoutines.mockResolvedValue([routineDetail]);
  service.todayOccurrences.mockResolvedValue({ date: "2026-04-12", occurrences: [occurrence] });
  service.getRoutineDetail.mockResolvedValue(routineDetail);
  service.routineHistory.mockResolvedValue({ history: [], nextCursor: null });
  service.routineOccurrencesRange.mockResolvedValue({ occurrences: [occurrence] });
  service.participantCandidates.mockResolvedValue({
    candidates: [{ id: USER, displayName: "Ana" }],
  });
  service.createRoutine.mockResolvedValue(routineDetail);
  service.updateRoutine.mockResolvedValue(routineDetail);
  service.deleteRoutine.mockResolvedValue({ deleted: true });
  service.pauseRoutine.mockResolvedValue({ ...routineDetail, state: "paused" });
  service.resumeRoutine.mockResolvedValue(routineDetail);
  service.addParticipant.mockResolvedValue(routineDetail);
  service.removeParticipant.mockResolvedValue(routineDetail);
  service.leaveRoutine.mockResolvedValue({ left: true });
  service.setPreferences.mockResolvedValue(routineDetail);
  service.resolveOccurrence.mockResolvedValue({
    occurrence: { ...occurrence, occurrence_id: ROUTINE, state: "done", resolved_by: USER },
  });
  service.correctOccurrence.mockResolvedValue({
    occurrence: { ...occurrence, occurrence_id: ROUTINE, state: "skipped", resolved_by: OTHER },
  });
  service.snoozeOccurrence.mockResolvedValue({
    occurrence: { ...occurrence, occurrence_id: ROUTINE },
    my: { snooze_count: 1, snoozed_until: "2026-04-12T07:40:00.000Z", dismissed_at: null },
    remaining: 2,
  });
  service.dismissOccurrence.mockResolvedValue({
    occurrence: { ...occurrence, occurrence_id: ROUTINE },
    my: { snooze_count: 0, snoozed_until: null, dismissed_at: "2026-04-12T07:30:00.000Z" },
  });
});

describe("authentication, scopes and validation", () => {
  it("answers 401 to an anonymous caller and 403 without routines:read", async () => {
    infra.caller = { kind: "anon" };
    let response = await listRoute(request("/api/v1/routines"));
    expect(response.status).toBe(401);
    infra.caller = session;
    infra.scopes = ["routines:read_write"];
    response = await listRoute(request("/api/v1/routines"));
    expect(response.status).toBe(403);
    expect(service.listRoutines).not.toHaveBeenCalled();
  });

  it("keeps every read under routines:read and every write under routines:read_write", async () => {
    infra.scopes = ["routines:read_write"];
    expect((await todayRoute(request("/api/v1/routines/today"))).status).toBe(403);
    expect((await candidatesRoute(request("/api/v1/routines/participant-candidates"))).status).toBe(403);
    expect((await detailRoute(request(`/api/v1/routines/${ROUTINE}`), params())).status).toBe(403);
    infra.scopes = ["routines:read"];
    expect((await createRoute(jsonRequest("/api/v1/routines", "POST", validBody))).status).toBe(403);
    expect(
      (await resolveRoute(
        jsonRequest(`/api/v1/routines/${ROUTINE}/occurrences/resolve`, "POST", {
          date: "2026-04-12",
          time: "09:00",
          state: "done",
        }),
        params(),
      )).status,
    ).toBe(403);
    expect(service.createRoutine).not.toHaveBeenCalled();
  });

  it("validates bodies and query strings with zod", async () => {
    let response = await createRoute(
      jsonRequest("/api/v1/routines", "POST", { title: "x", times: ["9:00"], category: "medication" }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    response = await todayRoute(request("/api/v1/routines/today?date=2026-02-30"));
    expect(response.status).toBe(400);
    response = await patchRoute(
      jsonRequest(`/api/v1/routines/${ROUTINE}`, "PATCH", {}),
      params(),
    );
    expect(response.status).toBe(400);
    response = await detailRoute(request("/api/v1/routines/not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
  });
});

describe("reads", () => {
  it("lists routines, passing include_paused", async () => {
    const response = await listRoute(request("/api/v1/routines?include_paused=false"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ routines: [routineDetail] });
    expect(service.listRoutines).toHaveBeenCalledWith(expect.anything(), USER, {
      includePaused: false,
    });
  });

  it("serves today's takes, detail, categories and candidates", async () => {
    let response = await todayRoute(request("/api/v1/routines/today?date=2026-04-12"));
    await expect(response.json()).resolves.toEqual({
      date: "2026-04-12",
      occurrences: [occurrence],
    });
    expect(service.todayOccurrences).toHaveBeenCalledWith(expect.anything(), USER, {
      date: "2026-04-12",
    });

    response = await categoriesRoute(request("/api/v1/routines/categories?locale=es"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      locale: "es",
      categories: expect.arrayContaining([
        expect.objectContaining({ key: "medication", label: "Medicación / salud", color: "sky", icon: "pill" }),
      ]),
    });

    response = await candidatesRoute(request("/api/v1/routines/participant-candidates?q=ana"));
    await expect(response.json()).resolves.toEqual({
      candidates: [{ id: USER, displayName: "Ana" }],
    });
    expect(service.participantCandidates).toHaveBeenCalledWith(expect.anything(), USER, { q: "ana" });

    response = await detailRoute(request(`/api/v1/routines/${ROUTINE}`), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ routine: routineDetail });
  });

  it("serves history and occurrence ranges", async () => {
    let response = await historyRoute(
      request(`/api/v1/routines/${ROUTINE}/history?cursor=abc&limit=10`),
      params(),
    );
    expect(response.status).toBe(200);
    expect(service.routineHistory).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE, {
      cursor: "abc",
      limit: 10,
    });
    response = await occurrencesRoute(
      request(`/api/v1/routines/${ROUTINE}/occurrences?from=2026-04-01&to=2026-04-30`),
      params(),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ occurrences: [occurrence] });
  });
});

describe("idempotent writes", () => {
  it("creates twice with the same Idempotency-Key without duplicating and replays the answer", async () => {
    const req = () =>
      jsonRequest("/api/v1/routines", "POST", validBody, { "idempotency-key": "create-1" });
    const first = await createRoute(req());
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody).toEqual({ routine: routineDetail });
    const second = await createRoute(req());
    expect(second.status).toBe(201);
    await expect(second.json()).resolves.toEqual(firstBody);
    expect(service.createRoutine).toHaveBeenCalledTimes(1);
    expect(service.createRoutine).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      expect.objectContaining({ title: "Medication", times: ["09:00"] }),
    );
  });

  it("rejects a reused key with a different payload", async () => {
    await createRoute(
      jsonRequest("/api/v1/routines", "POST", validBody, { "idempotency-key": "create-2" }),
    );
    const response = await createRoute(
      jsonRequest(
        "/api/v1/routines",
        "POST",
        { ...validBody, title: "Another" },
        { "idempotency-key": "create-2" },
      ),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { idempotency: "payload_mismatch" } },
    });
    expect(service.createRoutine).toHaveBeenCalledTimes(1);
  });

  it("resolves twice with the same key returning the same response and running once", async () => {
    const req = () =>
      jsonRequest(
        `/api/v1/routines/${ROUTINE}/occurrences/resolve`,
        "POST",
        { date: "2026-04-12", time: "09:00", state: "done" },
        { "idempotency-key": "resolve-1" },
      );
    const first = await resolveRoute(req(), params());
    expect(first.status).toBe(200);
    const body = await first.json();
    const second = await resolveRoute(req(), params());
    await expect(second.json()).resolves.toEqual(body);
    expect(service.resolveOccurrence).toHaveBeenCalledTimes(1);
  });

  it("replays delete and leave 204 without repeating the service call", async () => {
    const req = () =>
      request(`/api/v1/routines/${ROUTINE}`, {
        method: "DELETE",
        headers: { "idempotency-key": "delete-1" },
      });
    expect((await deleteRoute(req(), params())).status).toBe(204);
    expect((await deleteRoute(req(), params())).status).toBe(204);
    expect(service.deleteRoutine).toHaveBeenCalledTimes(1);

    const leaveReq = () =>
      request(`/api/v1/routines/${ROUTINE}/leave`, {
        method: "POST",
        headers: { "idempotency-key": "leave-1" },
      });
    expect((await leaveRoute(leaveReq(), params())).status).toBe(204);
    expect((await leaveRoute(leaveReq(), params())).status).toBe(204);
    expect(service.leaveRoutine).toHaveBeenCalledTimes(1);
  });

  it("wraps patch, pause, resume, participants, preferences, correct, snooze and dismiss in idempotency", async () => {
    await patchRoute(
      jsonRequest(
        `/api/v1/routines/${ROUTINE}`,
        "PATCH",
        { title: "Meds" },
        { "idempotency-key": "p1" },
      ),
      params(),
    );
    expect(service.updateRoutine).toHaveBeenCalledTimes(1);
    expect(
      (await pauseRoute(request(`/api/v1/routines/${ROUTINE}/pause`, { method: "POST" }), params()))
        .status,
    ).toBe(200);
    expect(
      (await resumeRoute(request(`/api/v1/routines/${ROUTINE}/resume`, { method: "POST" }), params()))
        .status,
    ).toBe(200);
    const add = await addParticipantRoute(
      jsonRequest(
        `/api/v1/routines/${ROUTINE}/participants`,
        "POST",
        { user_id: OTHER },
        { "idempotency-key": "add-1" },
      ),
      params(),
    );
    expect(add.status).toBe(200);
    expect(service.addParticipant).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE, OTHER);
    const remove = await removeParticipantRoute(
      request(`/api/v1/routines/${ROUTINE}/participants/${OTHER}`, {
        method: "DELETE",
        headers: { "idempotency-key": "rm-1" },
      }),
      { params: Promise.resolve({ id: ROUTINE, userId: OTHER }) },
    );
    expect(remove.status).toBe(200);
    expect(service.removeParticipant).toHaveBeenCalledWith(expect.anything(), USER, ROUTINE, OTHER);
    const pref = await preferencesRoute(
      jsonRequest(`/api/v1/routines/${ROUTINE}/preferences`, "PUT", { alarm_mode: "notification" }),
      params(),
    );
    expect(pref.status).toBe(200);
    const correct = await correctRoute(
      jsonRequest(
        `/api/v1/routines/${ROUTINE}/occurrences/correct`,
        "POST",
        { date: "2026-04-12", time: "09:00", state: "skipped", note: "mistake" },
      ),
      params(),
    );
    expect(correct.status).toBe(200);
    const snooze = await snoozeRoute(
      jsonRequest(`/api/v1/routines/${ROUTINE}/occurrences/snooze`, "POST", {
        date: "2026-04-12",
        time: "09:00",
      }),
      params(),
    );
    expect(snooze.status).toBe(200);
    await expect(snooze.json()).resolves.toMatchObject({ remaining: 2 });
    const dismiss = await dismissRoute(
      jsonRequest(`/api/v1/routines/${ROUTINE}/occurrences/dismiss`, "POST", {
        date: "2026-04-12",
        time: "09:00",
      }),
      params(),
    );
    expect(dismiss.status).toBe(200);
    await expect(dismiss.json()).resolves.toMatchObject({
      my: { dismissed_at: "2026-04-12T07:30:00.000Z" },
    });
  });
});

describe("domain error mapping", () => {
  const cases: Array<[RoutinesDomainErrorCode, number]> = [
    ["validation_failed", 400],
    ["insufficient_scope", 403],
    ["forbidden", 403],
    ["not_found", 404],
    ["occurrence_not_found", 404],
    ["occurrence_open", 409],
    ["occurrence_closed", 409],
    ["owner_cannot_leave", 409],
    ["owner_protected", 409],
    ["snooze_limit_reached", 409],
    ["routine_paused", 409],
  ];

  for (const [code, status] of cases) {
    it(`maps ${code} to ${status} with the stable code and details`, async () => {
      service.getRoutineDetail.mockRejectedValue(
        new RoutinesDomainError(code, "boom", { state: "done" }),
      );
      const response = await detailRoute(request(`/api/v1/routines/${ROUTINE}`), params());
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toMatchObject({
        error: { code, details: { state: "done" } },
      });
    });
  }

  it("keeps occurrence_closed winner details on a double mark", async () => {
    service.resolveOccurrence.mockRejectedValue(
      new RoutinesDomainError("occurrence_closed", "closed", {
        state: "done",
        resolved_by: OTHER,
        resolved_at: "2026-04-12T07:00:00.000Z",
      }),
    );
    const response = await resolveRoute(
      jsonRequest(`/api/v1/routines/${ROUTINE}/occurrences/resolve`, "POST", {
        date: "2026-04-12",
        time: "09:00",
        state: "skipped",
      }),
      params(),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "occurrence_closed",
        details: { state: "done", resolved_by: OTHER },
      },
    });
  });

  it("refuses the creator leaving with 409 owner_cannot_leave", async () => {
    service.leaveRoutine.mockRejectedValue(
      new RoutinesDomainError("owner_cannot_leave", "creator cannot leave"),
    );
    const response = await leaveRoute(
      request(`/api/v1/routines/${ROUTINE}/leave`, { method: "POST" }),
      params(),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "owner_cannot_leave" },
    });
  });
});
