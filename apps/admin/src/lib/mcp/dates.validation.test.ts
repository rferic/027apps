import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { datesToolRegistry } from "./dates";

/**
 * The MCP tools run the real Dates use cases, so the three time shapes and the
 * source-date rule are validated by the same temporal domain and source guard
 * as the REST API and the panel. This suite keeps the service real and fakes
 * only the database rows it needs to reach the domain checks.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const SOURCE = "11111111-1111-4111-8111-111111111111";
const LOCAL = "22222222-2222-4222-8222-222222222222";

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["dates:read", "dates:read_write"],
  roleCap: "user",
  userId: USER,
};

function context() {
  return { caller: delegated, requestId: "req-1", moduleKey: "dates" };
}

function eventRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: "Event",
    kind: "reminder",
    recurrence: "none",
    all_day: false,
    starts_on_text: null,
    ends_on_text: null,
    starts_at: "2027-01-01T09:00:00.000Z",
    ends_at: null,
    tz: "UTC",
    notes: null,
    reminder_spec: [],
    created_by: USER,
    last_edited_by: USER,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    source_module_key: null,
    source_record_id: null,
    source_field: null,
    archived_at: null,
    dismissed_at: null,
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

const sourceRow = eventRow(SOURCE, {
  kind: "source",
  source_module_key: "papers",
  source_record_id: "record-1",
  source_field: "expiry",
});

const localRow = eventRow(LOCAL);

const infra = vi.hoisted(() => ({
  db: { query: async () => ({ rows: [] }) } as {
    query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  },
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({ settingsDeps: { db: infra.db } }),
  runInTransaction: async (fn: (db: typeof infra.db) => Promise<unknown>) => fn(infra.db),
}));

beforeEach(() => {
  infra.db = {
    async query(sql, params = []) {
      if (
        sql.includes("from module_dates.dates_events e") &&
        sql.includes("where e.id = $1")
      ) {
        if (params[0] === SOURCE) return { rows: [sourceRow] };
        if (params[0] === LOCAL) return { rows: [localRow] };
        return { rows: [] };
      }
      if (sql.includes("from public.settings where key = $1")) return { rows: [] };
      throw new Error(`unexpected query: ${sql}`);
    },
  };
});

describe("Dates MCP tools validate like the API with the real use cases", () => {
  it("never accepts startsAt with allDay: true, endsAt <= startsAt or a mixed shape on create", async () => {
    const base = { title: "Event", kind: "reminder" as const };
    const cases = [
      {
        body: { ...base, allDay: true, startsOn: "2027-04-12", startsAt: "2027-04-12T09:00:00Z" },
        field: "startsAt",
      },
      {
        body: { ...base, allDay: true, startsOn: "2027-04-12", endsAt: "2027-04-12T10:00:00Z" },
        field: "endsAt",
      },
      {
        body: { ...base, allDay: true, startsOn: "2027-04-12", endsOn: "2027-04-11" },
        field: "endsOn",
      },
      {
        body: { ...base, allDay: false, startsOn: "2027-04-12" },
        field: "startsOn",
      },
      {
        body: { ...base, allDay: false, startsOn: "2027-04-12", endsOn: "2027-04-13" },
        field: "startsOn",
      },
      {
        body: {
          ...base,
          allDay: false,
          startsAt: "2027-04-12T10:00:00Z",
          endsAt: "2027-04-12T10:00:00Z",
        },
        field: "endsAt",
      },
      {
        body: { ...base, allDay: false },
        field: "startsAt",
      },
      {
        body: { title: "Birthday", kind: "birthday" as const, allDay: false, startsAt: "2027-04-12T09:00:00Z" },
        field: "recurrence",
      },
    ];
    for (const { body, field } of cases) {
      await expect(
        datesToolRegistry.dates_create!.run(body, context()),
        JSON.stringify(body),
      ).rejects.toMatchObject({ code: "validation_failed", details: { field } });
    }
  });

  it("rejects any date field of a source event on update with source_managed", async () => {
    const patches = [
      { allDay: true },
      { startsOn: "2027-01-11" },
      { endsOn: "2027-01-12" },
      { startsAt: "2027-01-11T09:00:00Z" },
      { endsAt: "2027-01-12T10:00:00Z" },
      { kind: "trip" },
    ];
    for (const patch of patches) {
      await expect(
        datesToolRegistry.dates_update!.run({ event_id: SOURCE, ...patch }, context()),
        JSON.stringify(patch),
      ).rejects.toMatchObject({
        code: "source_managed",
        details: { fields: Object.keys(patch) },
      });
    }
  });

  it("validates a change of time shape with the same rules as the API", async () => {
    const cases = [
      {
        patch: { allDay: true },
        field: "startsOn",
      },
      {
        patch: { allDay: true, startsOn: "2027-01-10", startsAt: "2027-01-10T09:00:00Z" },
        field: "startsAt",
      },
      {
        patch: { allDay: false, startsOn: "2027-01-10" },
        field: "startsOn",
      },
      {
        patch: {
          allDay: false,
          startsAt: "2027-01-10T10:00:00Z",
          endsAt: "2027-01-10T09:00:00Z",
        },
        field: "endsAt",
      },
    ];
    for (const { patch, field } of cases) {
      await expect(
        datesToolRegistry.dates_update!.run({ event_id: LOCAL, ...patch }, context()),
        JSON.stringify(patch),
      ).rejects.toMatchObject({ code: "validation_failed", details: { field } });
    }
  });
});
