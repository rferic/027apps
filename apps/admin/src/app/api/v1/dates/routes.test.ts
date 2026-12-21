import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import { GET as listRoute, POST as createRoute } from "./route";
import { GET as upcomingRoute } from "./upcoming/route";
import { GET as candidatesRoute } from "./participant-candidates/route";
import { GET as categoriesRoute } from "./categories/route";
import {
  DELETE as deleteRoute,
  GET as detailRoute,
  PATCH as patchRoute,
} from "./[id]/route";
import { POST as leaveRoute } from "./[id]/leave/route";

/**
 * The Events REST surface, pinned through the real route handlers: module
 * scopes, zod validation, the ADR 0007 envelope, idempotent creation, audience
 * writes and the domain error mappings (`source_managed`, `owner_cannot_leave`,
 * `not_found`).
 */

const USER = "33333333-3333-4333-8333-333333333333";
const EVENT = "11111111-1111-4111-8111-111111111111";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const service = vi.hoisted(() => ({
  listEvents: vi.fn(),
  upcomingEvents: vi.fn(),
  participantCandidates: vi.fn(),
  getEvent: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  leaveEvent: vi.fn(),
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

vi.mock("@027apps/dates/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/dates/service.js")>()),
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

function idemInsert(rows: Map<string, IdemRow>, params: unknown[]) {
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

function idemComplete(rows: Map<string, IdemRow>, params: unknown[]) {
  const row = rows.get(idemKey(params));
  if (row && row.request_hash === String(params[3]) && row.status === "pending") {
    row.status = "completed";
    row.response = JSON.parse(String(params[4])) as unknown;
  }
  return { rows: [] };
}

function idemDelete(rows: Map<string, IdemRow>, params: unknown[]) {
  if (params.length >= 4) {
    const id = idemKey(params);
    const row = rows.get(id);
    if (row && row.request_hash === String(params[3]) && row.status === "pending") {
      rows.delete(id);
    }
  }
  return { rows: [] };
}

function idempotencyDb(): Db {
  const rows = new Map<string, IdemRow>();
  return {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("INSERT INTO public.api_idempotency")) return idemInsert(rows, params);
      if (sql.includes("SELECT endpoint, request_hash, status, response")) {
        const row = rows.get(idemKey(params));
        return { rows: row ? [row] : [] };
      }
      if (sql.includes("UPDATE public.api_idempotency") && sql.includes("status = 'completed'")) {
        return idemComplete(rows, params);
      }
      if (sql.includes("DELETE FROM public.api_idempotency")) return idemDelete(rows, params);
      return { rows: [] };
    },
  };
}

const eventView = {
  id: EVENT,
  title: "Cena",
  kind: "reminder",
  recurrence: "none",
  allDay: false,
  startsOn: null,
  endsOn: null,
  startsAt: "2026-12-25T09:00:00.000Z",
  endsAt: null,
  tz: "UTC",
  notes: null,
  reminders: [],
  participants: [],
  source: null,
  created_by: USER,
  last_edited_by: USER,
  last_edited_at: "2026-12-20T10:00:00.000Z",
  created_at: "2026-12-20T10:00:00.000Z",
  updated_at: "2026-12-20T10:00:00.000Z",
};

function params(id = EVENT): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function request(url: string, init?: RequestInit): Request {
  return new Request(`http://localhost${url}`, init);
}

function jsonRequest(url: string, method: string, body: unknown, headers: Record<string, string> = {}): Request {
  return request(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["dates:read", "dates:read_write"];
  infra.db = idempotencyDb();
  service.listEvents.mockResolvedValue([eventView]);
  service.upcomingEvents.mockResolvedValue([eventView]);
  service.participantCandidates.mockResolvedValue([{ id: USER, displayName: "Ana" }]);
  service.getEvent.mockResolvedValue(eventView);
  service.createEvent.mockResolvedValue(eventView);
  service.updateEvent.mockResolvedValue(eventView);
  service.deleteEvent.mockResolvedValue(undefined);
  service.leaveEvent.mockResolvedValue(undefined);
});

describe("GET /api/v1/dates", () => {
  it("answers 401 to an anonymous caller and 403 without dates:read", async () => {
    infra.caller = { kind: "anon" };
    let response = await listRoute(request("/api/v1/dates?from=2026-04-01&to=2026-04-30"));
    expect(response.status).toBe(401);
    infra.caller = session;
    infra.scopes = ["dates:read_write"];
    response = await listRoute(request("/api/v1/dates?from=2026-04-01&to=2026-04-30"));
    expect(response.status).toBe(403);
    expect(service.listEvents).not.toHaveBeenCalled();
  });

  it("validates the from/to range and passes the kind filter", async () => {
    let response = await listRoute(request("/api/v1/dates?from=2026-04-01"));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    response = await listRoute(request("/api/v1/dates?from=2026-04-30&to=2026-04-01"));
    expect(response.status).toBe(400);
    response = await listRoute(request("/api/v1/dates?from=2026-04-01&to=2026-04-30&kind=birthday"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ events: [eventView] });
    expect(service.listEvents).toHaveBeenCalledWith(expect.anything(), USER, {
      from: "2026-04-01",
      to: "2026-04-30",
      kind: "birthday",
    });
  });

  it("maps a domain validation failure to the envelope", async () => {
    service.listEvents.mockRejectedValue(new EventsDomainError("validation_failed", "bad range", { field: "from" }));
    const response = await listRoute(request("/api/v1/dates?from=2026-04-01&to=2026-04-30"));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { field: "from" } },
    });
  });
});

describe("GET /api/v1/dates/upcoming and /participant-candidates", () => {
  it("keeps upcoming under dates:read, validates days and passes it", async () => {
    infra.scopes = ["dates:read_write"];
    let response = await upcomingRoute(request("/api/v1/dates/upcoming"));
    expect(response.status).toBe(403);
    infra.scopes = ["dates:read"];
    response = await upcomingRoute(request("/api/v1/dates/upcoming?days=366"));
    expect(response.status).toBe(400);
    response = await upcomingRoute(request("/api/v1/dates/upcoming?days=7"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ events: [eventView] });
    expect(service.upcomingEvents).toHaveBeenCalledWith(expect.anything(), USER, { days: 7 });
  });

  it("serves participant candidates with dates:read and forwards q", async () => {
    infra.scopes = ["dates:read_write"];
    let response = await candidatesRoute(request("/api/v1/dates/participant-candidates"));
    expect(response.status).toBe(403);
    infra.scopes = ["dates:read"];
    response = await candidatesRoute(request("/api/v1/dates/participant-candidates?q=ana"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      candidates: [{ id: USER, displayName: "Ana" }],
    });
    expect(service.participantCandidates).toHaveBeenCalledWith(expect.anything(), { q: "ana" });
  });
});

describe("GET /api/v1/dates/categories", () => {
  it("serves the closed 6-group, 18-category catalogue translated to the request locale", async () => {
    infra.scopes = ["dates:read_write"];
    let response = await categoriesRoute(request("/api/v1/dates/categories"));
    expect(response.status).toBe(403);
    infra.scopes = ["dates:read"];

    response = await categoriesRoute(
      request("/api/v1/dates/categories?locale=es", {
        headers: { "accept-language": "fr" },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      locale: string;
      groups: { key: string; label: string; color: string; icon: string }[];
      categories: {
        key: string;
        group_key: string;
        label: string;
        sort_order: number;
        color: string;
        icon: string;
      }[];
      source: { key: string; label: string; color: string; icon: string };
    };
    expect(body.locale).toBe("es");
    expect(body.groups).toHaveLength(6);
    expect(body.categories).toHaveLength(18);
    expect(body.groups[0]).toMatchObject({
      key: "family",
      label: "Familia",
      color: "rose",
      icon: "users",
    });
    expect(body.categories.find((row) => row.key === "birthday")).toMatchObject({
      label: "Cumpleaños",
      group_key: "family",
      color: "rose",
      icon: "cake",
    });
    expect(body.categories.find((row) => row.key === "bill")).toMatchObject({
      label: "Recibo/Pago",
      group_key: "home_life",
      color: "amber",
      icon: "receipt",
    });
    expect(body.source).toEqual({
      key: "source",
      label: "Evento enlazado",
      color: "slate",
      icon: "link",
    });

    const french = (await (
      await categoriesRoute(
        request("/api/v1/dates/categories", {
          headers: { "accept-language": "fr-CA,fr;q=0.9" },
        }),
      )
    ).json()) as { locale: string; categories: { key: string; label: string }[] };
    expect(french.locale).toBe("fr");
    expect(french.categories.find((row) => row.key === "trip")?.label).toBe("Voyage");

    expect(
      (await categoriesRoute(request("/api/v1/dates/categories?file=x"))).status,
    ).toBe(400);
  });
});

describe("GET /api/v1/dates/{id}", () => {
  it("answers 404 for a malformed id before calling the service", async () => {
    const response = await detailRoute(request("/api/v1/dates/not-a-uuid"), params("not-a-uuid"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
    expect(service.getEvent).not.toHaveBeenCalled();
  });

  it("returns the event with last_edited_by/at", async () => {
    const response = await detailRoute(request(`/api/v1/dates/${EVENT}`), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      event: { id: EVENT, last_edited_by: USER, last_edited_at: "2026-12-20T10:00:00.000Z" },
    });
    expect(service.getEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT);
  });

  it("maps a non-audience read to 404", async () => {
    service.getEvent.mockRejectedValue(new EventsDomainError("not_found", "event not found"));
    const response = await detailRoute(request(`/api/v1/dates/${EVENT}`), params());
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });
});

describe("POST /api/v1/dates", () => {
  const body = {
    title: "Cumple",
    kind: "birthday",
    allDay: true,
    startsOn: "2027-04-12",
  };

  it("requires dates:read_write and rejects source or an incoherent body at the edge", async () => {
    infra.scopes = ["dates:read"];
    let response = await createRoute(jsonRequest("/api/v1/dates", "POST", body));
    expect(response.status).toBe(403);
    infra.scopes = ["dates:read_write"];
    response = await createRoute(
      jsonRequest("/api/v1/dates", "POST", { ...body, kind: "source" }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    response = await createRoute(
      jsonRequest("/api/v1/dates", "POST", { ...body, startsOn: "2027-02-30" }),
    );
    expect(response.status).toBe(400);
    expect(service.createEvent).not.toHaveBeenCalled();
  });

  it("creates an event with any catalogue category", async () => {
    const body = {
      title: "Recibo de la luz",
      kind: "bill",
      allDay: true,
      startsOn: "2027-04-12",
    };
    const response = await createRoute(jsonRequest("/api/v1/dates", "POST", body));
    expect(response.status).toBe(201);
    expect(service.createEvent).toHaveBeenCalledWith(expect.anything(), USER, body);
  });

  it("creates once with 201 and maps the domain time validation to 400", async () => {
    let response = await createRoute(jsonRequest("/api/v1/dates", "POST", body));
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ event: eventView });
    expect(service.createEvent).toHaveBeenCalledWith(expect.anything(), USER, body);

    service.createEvent.mockRejectedValue(
      new EventsDomainError("validation_failed", "startsAt is not accepted on an all-day event", {
        field: "startsAt",
      }),
    );
    response = await createRoute(
      jsonRequest("/api/v1/dates", "POST", { ...body, startsAt: "2027-04-12T09:00:00Z" }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { field: "startsAt" } },
    });
  });

  it("creates once when two calls share the Idempotency-Key and replays the answer", async () => {
    const first = await createRoute(
      jsonRequest("/api/v1/dates", "POST", body, { "idempotency-key": "same-key" }),
    );
    const second = await createRoute(
      jsonRequest("/api/v1/dates", "POST", body, { "idempotency-key": "same-key" }),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await second.json()).toEqual(await first.json());
    expect(service.createEvent).toHaveBeenCalledTimes(1);
  });

  it("uses a fresh key for a second write and conflicts on a reused key with another payload", async () => {
    await createRoute(jsonRequest("/api/v1/dates", "POST", body, { "idempotency-key": "key-1" }));
    await createRoute(jsonRequest("/api/v1/dates", "POST", body, { "idempotency-key": "key-2" }));
    expect(service.createEvent).toHaveBeenCalledTimes(2);

    const conflict = await createRoute(
      jsonRequest("/api/v1/dates", "POST", { ...body, title: "Otro" }, { "idempotency-key": "key-1" }),
    );
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toMatchObject({ error: { code: "conflict" } });
    expect(service.createEvent).toHaveBeenCalledTimes(2);
  });
});

describe("PATCH /api/v1/dates/{id}", () => {
  it("requires dates:read_write and refuses an empty patch", async () => {
    infra.scopes = ["dates:read"];
    let response = await patchRoute(
      jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", { title: "Nueva" }),
      params(),
    );
    expect(response.status).toBe(403);
    infra.scopes = ["dates:read_write"];
    response = await patchRoute(jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", {}), params());
    expect(response.status).toBe(400);
    expect(service.updateEvent).not.toHaveBeenCalled();
  });

  it("lets any audience edit and returns the updated resource", async () => {
    const response = await patchRoute(
      jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", { title: "Nueva", notes: null }),
      params(),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ event: eventView });
    expect(service.updateEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT, {
      title: "Nueva",
      notes: null,
    });
  });

  it("forwards a local category change and rejects it on a source event", async () => {
    const response = await patchRoute(
      jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", { kind: "trip" }),
      params(),
    );
    expect(response.status).toBe(200);
    expect(service.updateEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT, {
      kind: "trip",
    });

    service.updateEvent.mockRejectedValueOnce(
      new EventsDomainError("source_managed", "managed by origin", { fields: ["kind"] }),
    );
    const refused = await patchRoute(
      jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", { kind: "trip" }),
      params(),
    );
    expect(refused.status).toBe(409);
    await expect(refused.json()).resolves.toMatchObject({ error: { code: "source_managed" } });
  });

  it("rejects every date field of a source event with 409 source_managed", async () => {
    for (const patch of [
      { allDay: true },
      { startsOn: "2027-01-11" },
      { endsOn: "2027-01-12" },
      { startsAt: "2027-01-11T09:00:00Z" },
      { endsAt: "2027-01-11T10:00:00Z" },
      { kind: "trip" },
    ]) {
      service.updateEvent.mockRejectedValueOnce(
        new EventsDomainError("source_managed", "managed by origin", { fields: Object.keys(patch) }),
      );
      const response = await patchRoute(
        jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", patch),
        params(),
      );
      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toMatchObject({ error: { code: "source_managed" } });
    }
  });

  it("maps a non-audience PATCH to 404", async () => {
    service.updateEvent.mockRejectedValue(new EventsDomainError("not_found", "event not found"));
    const response = await patchRoute(
      jsonRequest(`/api/v1/dates/${EVENT}`, "PATCH", { title: "x" }),
      params(),
    );
    expect(response.status).toBe(404);
  });
});

describe("DELETE /api/v1/dates/{id} and leave", () => {
  it("deletes with 204 and no body", async () => {
    const response = await deleteRoute(
      request(`/api/v1/dates/${EVENT}`, { method: "DELETE" }),
      params(),
    );
    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe("");
    expect(service.deleteEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT);
  });

  it("answers 404 for a malformed id on delete and leave", async () => {
    let response = await deleteRoute(
      request("/api/v1/dates/nope", { method: "DELETE" }),
      params("nope"),
    );
    expect(response.status).toBe(404);
    response = await leaveRoute(
      request("/api/v1/dates/nope/leave", { method: "POST" }),
      params("nope"),
    );
    expect(response.status).toBe(404);
    expect(service.deleteEvent).not.toHaveBeenCalled();
    expect(service.leaveEvent).not.toHaveBeenCalled();
  });

  it("leaves with 204, refuses the creator with 409 owner_cannot_leave and a stranger with 404", async () => {
    let response = await leaveRoute(
      request(`/api/v1/dates/${EVENT}/leave`, { method: "POST" }),
      params(),
    );
    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe("");
    expect(service.leaveEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT);

    service.leaveEvent.mockRejectedValueOnce(
      new EventsDomainError("owner_cannot_leave", "the event owner cannot leave"),
    );
    response = await leaveRoute(
      request(`/api/v1/dates/${EVENT}/leave`, { method: "POST" }),
      params(),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "owner_cannot_leave" } });

    service.leaveEvent.mockRejectedValueOnce(new EventsDomainError("not_found", "not a participant"));
    response = await leaveRoute(
      request(`/api/v1/dates/${EVENT}/leave`, { method: "POST" }),
      params(),
    );
    expect(response.status).toBe(404);
  });

  it("answers 403 on leave without dates:read_write", async () => {
    infra.scopes = ["dates:read"];
    const response = await leaveRoute(
      request(`/api/v1/dates/${EVENT}/leave`, { method: "POST" }),
      params(),
    );
    expect(response.status).toBe(403);
    expect(service.leaveEvent).not.toHaveBeenCalled();
  });

  it("never leaks unknown error internals", async () => {
    service.deleteEvent.mockRejectedValue(new Error("SQL select * from module_dates.dates_events"));
    const response = await deleteRoute(
      request(`/api/v1/dates/${EVENT}`, { method: "DELETE" }),
      params(),
    );
    expect(response.status).toBe(500);
    const body = await response.text();
    expect(body).toContain('"code":"internal"');
    expect(body).not.toContain("module_dates");
  });

});
