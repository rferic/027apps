import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import { datesToolRegistry } from "./dates";

/**
 * Dates' MCP registry must cover the manifest exactly, validate the same time
 * shapes as the API and run the route use cases with audience filtering,
 * idempotency, source-date protection and the shared error envelope. Responses
 * never carry notes or participants.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const EVENT = "11111111-1111-4111-8111-111111111111";

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["dates:read", "dates:read_write"],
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
  return { caller, requestId: "req-1", moduleKey: "dates" };
}

const MANIFEST = validateManifest(
  JSON.parse(
    readFileSync(new URL("../../../../../packages/dates/manifest.json", import.meta.url), "utf8"),
  ),
);

const service = vi.hoisted(() => ({
  upcomingEvents: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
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

vi.mock("@027apps/dates/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/dates/service.js")>()),
  ...service,
}));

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
  notes: "secret note",
  reminders: [],
  participants: [{ id: "p-1", displayName: "Luis", userId: USER, sortOrder: 0 }],
  source: null,
  created_by: USER,
  last_edited_by: USER,
  last_edited_at: "2026-12-20T10:00:00.000Z",
  created_at: "2026-12-20T10:00:00.000Z",
  updated_at: "2026-12-20T10:00:00.000Z",
};

function withoutPrivacyFields(): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...eventView };
  delete copy.notes;
  delete copy.participants;
  return copy;
}

beforeEach(() => {
  vi.clearAllMocks();
  idem.records.clear();
  infra.db = { query: async () => ({ rows: [] }) };
  service.upcomingEvents.mockResolvedValue([eventView]);
  service.createEvent.mockResolvedValue(eventView);
  service.updateEvent.mockResolvedValue(eventView);
  service.deleteEvent.mockResolvedValue(undefined);
});

describe("Dates MCP registry", () => {
  it("covers the manifest's mcp_tools exactly: one read and three writes", () => {
    expect(Object.keys(datesToolRegistry).sort()).toEqual(
      MANIFEST.mcp_tools.map((tool) => tool.name).sort(),
    );
    expect(MANIFEST.mcp_tools).toMatchObject([
      { name: "dates_list_upcoming", kind: "read", scopes: ["dates:read"], audience: "user", exposure: "default" },
      { name: "dates_create", kind: "write", scopes: ["dates:read_write"], audience: "user", exposure: "default" },
      { name: "dates_update", kind: "write", scopes: ["dates:read_write"], audience: "user", exposure: "default" },
      { name: "dates_delete", kind: "write", scopes: ["dates:read_write"], audience: "user", exposure: "optional" },
    ]);
  });

  it("advertises strict JSON objects and validates the three time shapes at the edge", () => {
    for (const [name, entry] of Object.entries(datesToolRegistry)) {
      const schema = z.toJSONSchema(entry.schema, { io: "input", unrepresentable: "any" });
      expect(schema, name).toMatchObject({ type: "object", additionalProperties: false });
      expect(entry.schema.safeParse(undefined).success, name).toBe(name === "dates_list_upcoming");
    }

    const create = datesToolRegistry.dates_create!.schema;
    expect(create.safeParse({ title: "Trip", kind: "reminder", allDay: true, startsOn: "2027-04-12" }).success).toBe(true);
    expect(create.safeParse({ title: "Bill", kind: "bill", allDay: true, startsOn: "2027-04-12" }).success).toBe(true);
    expect(create.safeParse({ title: "Trip", kind: "coffee", allDay: true, startsOn: "2027-04-12" }).success).toBe(false);
    expect(create.safeParse({ title: "Trip", kind: "reminder", startsAt: "2027-04-12T09:00:00Z", endsAt: "2027-04-12T10:00:00Z" }).success).toBe(true);
    expect(create.safeParse({ title: "Trip", kind: "reminder", startsOn: "2027-02-30" }).success).toBe(false);
    expect(create.safeParse({ title: "Trip", kind: "source", startsOn: "2027-04-12" }).success).toBe(false);
    expect(create.safeParse({ title: "Trip", kind: "reminder", startsOn: "2027-04-12", extra: true }).success).toBe(false);

    const update = datesToolRegistry.dates_update!.schema;
    expect(update.safeParse({ event_id: EVENT, title: "Nueva" }).success).toBe(true);
    expect(update.safeParse({ event_id: EVENT, kind: "trip" }).success).toBe(true);
    expect(update.safeParse({ event_id: EVENT, kind: "source" }).success).toBe(false);
    expect(update.safeParse({ event_id: EVENT, allDay: false, startsAt: "2027-04-12T09:00:00Z" }).success).toBe(true);
    expect(update.safeParse({ event_id: EVENT }).success, "nothing to update").toBe(false);
    expect(update.safeParse({ title: "Nueva" }).success, "event_id required").toBe(false);
  });

  it("lists the caller's upcoming events through the route use case, without notes or participants", async () => {
    const result = await datesToolRegistry.dates_list_upcoming!.run({ days: 7 }, context());
    expect(service.upcomingEvents).toHaveBeenCalledWith(expect.anything(), USER, { days: 7 });
    expect(result).toEqual({ events: [withoutPrivacyFields()] });
    expect(JSON.stringify(result)).not.toContain("secret note");

    await datesToolRegistry.dates_list_upcoming!.run({}, context());
    expect(service.upcomingEvents).toHaveBeenLastCalledWith(expect.anything(), USER, {});

    await expect(
      datesToolRegistry.dates_list_upcoming!.run({}, context(serviceCaller)),
    ).rejects.toMatchObject({ code: "insufficient_scope" });
  });

  it("creates an event through the same use case and replays an idempotency key", async () => {
    const body = {
      title: "Cumple",
      kind: "birthday" as const,
      allDay: true,
      startsOn: "2027-04-12",
    };
    const first = await datesToolRegistry.dates_create!.run(
      { ...body, idempotency_key: "same-key" },
      context(),
    );
    const second = await datesToolRegistry.dates_create!.run(
      { ...body, idempotency_key: "same-key" },
      context(),
    );
    expect(service.createEvent).toHaveBeenCalledTimes(1);
    expect(service.createEvent).toHaveBeenCalledWith(expect.anything(), USER, body);
    expect(first).toEqual({ event: withoutPrivacyFields() });
    expect(second).toEqual(first);

    await expect(
      datesToolRegistry.dates_create!.run(
        { ...body, title: "Otro", idempotency_key: "same-key" },
        context(),
      ),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(service.createEvent).toHaveBeenCalledTimes(1);
  });

  it("maps the domain time validation and source protection to the Core envelope", async () => {
    service.createEvent.mockRejectedValueOnce(
      new EventsDomainError("validation_failed", "startsAt is not accepted on an all-day event", {
        field: "startsAt",
      }),
    );
    await expect(
      datesToolRegistry.dates_create!.run(
        {
          title: "Cumple",
          kind: "birthday",
          allDay: true,
          startsOn: "2027-04-12",
          startsAt: "2027-04-12T09:00:00Z",
        },
        context(),
      ),
    ).rejects.toMatchObject({ code: "validation_failed", details: { field: "startsAt" } });

    service.updateEvent.mockRejectedValueOnce(
      new EventsDomainError("source_managed", "managed by origin", { fields: ["startsOn"] }),
    );
    await expect(
      datesToolRegistry.dates_update!.run(
        { event_id: EVENT, startsOn: "2027-01-11" },
        context(),
      ),
    ).rejects.toMatchObject({ code: "source_managed", details: { fields: ["startsOn"] } });
  });

  it("updates an event through the route use case and returns the edited resource", async () => {
    const result = await datesToolRegistry.dates_update!.run(
      { event_id: EVENT, title: "Nueva", allDay: true, startsOn: "2027-04-12" },
      context(),
    );
    expect(service.updateEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT, {
      title: "Nueva",
      allDay: true,
      startsOn: "2027-04-12",
    });
    expect(result).toEqual({ event: withoutPrivacyFields() });

    await expect(
      datesToolRegistry.dates_update!.run({ event_id: EVENT, title: "Nueva" }, context(serviceCaller)),
    ).rejects.toMatchObject({ code: "insufficient_scope" });
  });

  it("deletes an event through the route use case and confirms the deletion", async () => {
    const result = await datesToolRegistry.dates_delete!.run({ event_id: EVENT }, context());
    expect(service.deleteEvent).toHaveBeenCalledWith(expect.anything(), USER, EVENT);
    expect(result).toEqual({ deleted: true });

    await expect(
      datesToolRegistry.dates_delete!.run({ event_id: EVENT }, context(serviceCaller)),
    ).rejects.toMatchObject({ code: "insufficient_scope" });
    expect(service.deleteEvent).toHaveBeenCalledTimes(1);
  });
});
