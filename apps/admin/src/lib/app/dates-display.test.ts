import { describe, expect, it } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  currentMonth,
  eventCardBadge,
  eventCardDate,
  eventTimeSummary,
  formatEventInstant,
  formatEventTime,
  kindLabel,
  monthLabel,
  reminderText,
  safeMonth,
  shiftMonth,
  sourceInfoFor,
  sourceModuleLabel,
  weekdayLabels,
} from "./dates-display";

const en = pwaTranslator("en");
const es = pwaTranslator("es");

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    title: "Cumple",
    kind: "reminder",
    category: categoryStyleFor("reminder"),
    recurrence: "none",
    allDay: true,
    startsOn: "2026-04-12",
    endsOn: null,
    startsAt: "2026-04-12T07:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: null,
    reminders: [],
    participants: [],
    source: null,
    created_by: "o-1",
    last_edited_by: "o-1",
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

describe("eventTimeSummary", () => {
  it("summarises all-day single, all-day range, timed and timed range", () => {
    expect(eventTimeSummary(event(), "en", en)).toBe("All day on Apr 12, 2026");
    expect(
      eventTimeSummary(event({ startsOn: "2026-04-29", endsOn: "2026-05-02" }), "en", en),
    ).toBe("All day from Apr 29, 2026 to May 2, 2026");
    expect(
      eventTimeSummary(
        event({
          allDay: false,
          startsOn: null,
          startsAt: "2026-04-12T07:00:00.000Z",
        }),
        "en",
        en,
      ),
    ).toContain("Starts Apr 12, 2026, 09:00");
    const range = eventTimeSummary(
      event({
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T07:00:00.000Z",
        endsAt: "2026-04-12T09:00:00.000Z",
      }),
      "es",
      es,
    );
    expect(range).toContain("12 abr 2026");
    expect(range).toContain("09:00");
    expect(range).toContain("11:00");
  });
});

describe("event cards", () => {
  it("shows All day or the time range, and the date or date range", () => {
    expect(eventCardBadge(event(), "en", en)).toBe("All day");
    expect(
      eventCardBadge(
        event({ allDay: false, startsOn: null, startsAt: "2026-04-12T07:00:00.000Z" }),
        "en",
        en,
      ),
    ).toBe("09:00");
    expect(
      eventCardBadge(
        event({
          allDay: false,
          startsOn: null,
          startsAt: "2026-04-12T07:00:00.000Z",
          endsAt: "2026-04-12T09:00:00.000Z",
        }),
        "en",
        en,
      ),
    ).toBe("09:00 – 11:00");

    expect(eventCardDate(event(), "en")).toBe("Apr 12, 2026");
    expect(eventCardDate(event({ startsOn: "2026-04-29", endsOn: "2026-05-02" }), "en")).toBe(
      "Apr 29, 2026 – May 2, 2026",
    );
    expect(
      eventCardDate(
        event({
          allDay: false,
          startsOn: null,
          startsAt: "2026-04-20T22:00:00.000Z",
          endsAt: "2026-04-21T01:00:00.000Z",
          tz: "UTC",
        }),
        "en",
      ),
    ).toBe("Apr 20, 2026 – Apr 21, 2026");
  });

  it("formats instants and times in the event timezone", () => {
    expect(formatEventTime("2026-04-12T07:30:00.000Z", "Europe/Madrid", "en")).toBe("09:30");
    expect(formatEventInstant("2026-04-12T07:30:00.000Z", "Europe/Madrid", "en")).toContain(
      "09:30",
    );
  });
});

describe("labels and reminders", () => {
  it("names the four kinds and the origin module", () => {
    expect(kindLabel("birthday", "en")).toBe("Birthday");
    expect(kindLabel("anniversary", "en")).toBe("Anniversary");
    expect(kindLabel("reminder", "en")).toBe("Reminder");
    expect(kindLabel("source", "en")).toBe("Linked event");
    expect(kindLabel("trip", "es")).toBe("Viaje");
    expect(kindLabel("bill", "es")).toBe("Recibo/Pago");
    expect(sourceModuleLabel("documents")).toBe("Documents");
    expect(sourceModuleLabel("owe-no")).toBe("Owe No");
  });

  it("pluralises reminder offsets", () => {
    expect(reminderText({ value: 1, unit: "days" }, en)).toBe("1 day before");
    expect(reminderText({ value: 2, unit: "days" }, en)).toBe("2 days before");
    expect(reminderText({ value: 1, unit: "hours" }, es)).toBe("1 hora antes");
    expect(reminderText({ value: 3, unit: "hours" }, es)).toBe("3 horas antes");
  });
});

describe("month helpers", () => {
  it("navigates months and ignores an invalid month query", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(safeMonth("2026-04")).toBe("2026-04");
    expect(safeMonth("2026-13")).toBe(currentMonth());
    expect(safeMonth("not-a-month")).toBe(currentMonth());
    expect(monthLabel("2026-04", "en")).toContain("2026");
    expect(weekdayLabels("en")).toHaveLength(7);
  });
});

describe("sourceInfoFor", () => {
  it("shows the locked date, origin reference and link to the origin module", () => {
    const info = sourceInfoFor(
      event({
        kind: "source",
        title: "Passport",
        source: { moduleKey: "documents", recordId: "doc-42", field: "expires_on" },
      }),
      "en",
      en,
    );
    expect(info).not.toBeNull();
    expect(info?.summary).toBe("All day on Apr 12, 2026");
    expect(info?.managedBy).toBe("Managed by Documents");
    expect(info?.reference).toContain("documents / doc-42 / expires_on");
    expect(info?.openLabel).toBe("Open Documents");
    expect(info?.href).toBe("/app/documents");
    expect(sourceInfoFor(event(), "en", en)).toBeNull();
  });
});
