import { describe, expect, it } from "vitest";
import {
  createEventSchema,
  listEventsQuerySchema,
  participantCandidatesQuerySchema,
  upcomingEventsQuerySchema,
  updateEventSchema,
} from "./schemas";

describe("events API schemas", () => {
  it("accepts the three time shapes on create", () => {
    expect(
      createEventSchema.parse({ title: "Cumple", kind: "birthday", allDay: true, startsOn: "2026-04-12" }),
    ).toMatchObject({ kind: "birthday", allDay: true, startsOn: "2026-04-12" });
    expect(
      createEventSchema.parse({
        title: "Dentista",
        kind: "reminder",
        startsAt: "2026-04-12T09:00:00Z",
      }),
    ).toMatchObject({ kind: "reminder", startsAt: "2026-04-12T09:00:00Z" });
    expect(
      createEventSchema.parse({
        title: "Viaje",
        kind: "reminder",
        startsAt: "2026-04-12T09:00:00Z",
        endsAt: "2026-04-12T11:00:00Z",
        reminders: [{ value: 2, unit: "days" }],
        participants: [{ display_name: "Ana" }, { user_id: "33333333-3333-4333-8333-333333333333" }],
      }),
    ).toMatchObject({ endsAt: "2026-04-12T11:00:00Z" });
  });

  it("rejects source as a create kind, unknown fields and malformed dates", () => {
    expect(
      createEventSchema.parse({
        title: "Recibo",
        kind: "bill",
        allDay: true,
        startsOn: "2026-04-12",
      }).kind,
    ).toBe("bill");
    expect(
      createEventSchema.parse({
        title: "Cole",
        kind: "extracurricular",
        startsAt: "2026-04-12T09:00:00Z",
      }).kind,
    ).toBe("extracurricular");
    expect(
      createEventSchema.safeParse({ title: "Doc", kind: "source", allDay: true, startsOn: "2026-04-12" })
        .success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({ title: "X", kind: "coffee", startsAt: "2026-04-12T09:00:00Z" })
        .success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({ title: "Cumple", kind: "birthday", allDay: true, startsOn: "2026-04-12", extra: 1 })
        .success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({ title: "Cumple", kind: "birthday", allDay: true, startsOn: "2026-02-30" })
        .success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({ title: "Cumple", kind: "reminder", startsAt: "2026-04-12T09:00:00+02:00" })
        .success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({ title: "Cumple", kind: "reminder", participants: [{}] }).success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({
        title: "Cumple",
        kind: "reminder",
        startsAt: "2026-04-12T09:00:00Z",
        reminders: [{ value: 0, unit: "days" }],
      }).success,
    ).toBe(false);
    expect(
      createEventSchema.safeParse({
        title: "Cumple",
        kind: "reminder",
        startsAt: "2026-04-12T09:00:00Z",
        reminders: [{ value: 1, unit: "weeks" }],
      }).success,
    ).toBe(false);
  });

  it("keeps which date fields and category a PATCH carries and refuses an empty patch", () => {
    expect(updateEventSchema.parse({ startsOn: null }).startsOn).toBeNull();
    expect(updateEventSchema.parse({ kind: "child" }).kind).toBe("child");
    expect(updateEventSchema.safeParse({ kind: "source" }).success).toBe(false);
    expect(updateEventSchema.safeParse({}).success).toBe(false);
    expect(updateEventSchema.safeParse({ allDay: true, startsOn: "2026-04-12" }).success).toBe(true);
  });

  it("validates the list, upcoming and candidates queries", () => {
    expect(listEventsQuerySchema.parse({ from: "2026-04-01", to: "2026-04-30", kind: "birthday" })).toEqual({
      from: "2026-04-01",
      to: "2026-04-30",
      kind: "birthday",
    });
    expect(listEventsQuerySchema.parse({ from: "2026-04-01", to: "2026-04-30", kind: "trip" })).toEqual({
      from: "2026-04-01",
      to: "2026-04-30",
      kind: "trip",
    });
    expect(listEventsQuerySchema.safeParse({ from: "2026-04-01" }).success).toBe(false);
    expect(listEventsQuerySchema.safeParse({ from: "2026-04-30", to: "2026-04-01" }).success).toBe(false);
    expect(listEventsQuerySchema.safeParse({ from: "2026-04-01", to: "2026-04-30", kind: "nope" }).success).toBe(
      false,
    );
    expect(upcomingEventsQuerySchema.parse({ days: "7" }).days).toBe(7);
    expect(upcomingEventsQuerySchema.safeParse({ days: "0" }).success).toBe(false);
    expect(upcomingEventsQuerySchema.safeParse({ days: "366" }).success).toBe(false);
    expect(participantCandidatesQuerySchema.parse({ q: "ana" })).toEqual({ q: "ana" });
  });
});
