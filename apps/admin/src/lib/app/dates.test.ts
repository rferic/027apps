import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import type { PanelUser } from "@/lib/panel-guard";

const mocks = vi.hoisted(() => ({
  getInfra: vi.fn(),
  runInTransaction: vi.fn(),
  moduleScopesForCaller: vi.fn(),
  readEventsFormSettings: vi.fn(),
  getEvent: vi.fn(),
  listEvents: vi.fn(),
  participantCandidates: vi.fn(),
  upcomingEvents: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: mocks.getInfra,
  runInTransaction: mocks.runInTransaction,
}));
vi.mock("@027apps/core/modules/service.js", () => ({
  moduleScopesForCaller: mocks.moduleScopesForCaller,
}));
vi.mock("@027apps/dates/panel.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/dates/panel.js")>();
  return { ...actual, readEventsFormSettings: mocks.readEventsFormSettings };
});
vi.mock("@027apps/dates/service.js", () => ({
  getEvent: mocks.getEvent,
  listEvents: mocks.listEvents,
  participantCandidates: mocks.participantCandidates,
  upcomingEvents: mocks.upcomingEvents,
}));

import {
  datesEventsContext,
  hasDatesAccess,
  loadDatesCalendar,
  loadDatesCreateContext,
  loadDatesEditContext,
  loadDatesEventDetail,
  loadDatesUpcoming,
} from "./dates";

const USER: PanelUser = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user",
  locale: "en",
  theme: "system",
};
const OTHER: PanelUser = { ...USER, id: "u-2" };
const EVENT_ID = "10000000-0000-4000-8000-000000000001";

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: EVENT_ID,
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
    created_by: USER.id,
    last_edited_by: OTHER.id,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

let db: { query: ReturnType<typeof vi.fn> };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  db = { query: vi.fn().mockResolvedValue({ rows: [{ display_name: "Luis" }] }) };
  mocks.getInfra.mockResolvedValue({ settingsDeps: { db } });
  mocks.runInTransaction.mockImplementation(async (fn: (client: unknown) => unknown) => fn(db));
  mocks.moduleScopesForCaller.mockResolvedValue(["dates:read", "dates:read_write"]);
  mocks.readEventsFormSettings.mockResolvedValue({
    tz: "Europe/Madrid",
    maxReminders: 5,
    defaultReminderValue: 1,
    defaultReminderUnit: "days",
  });
  mocks.participantCandidates.mockResolvedValue([
    { id: "u-1", displayName: "Ana" },
    { id: "u-2", displayName: "Luis" },
  ]);
});

describe("datesAccess", () => {
  it("builds the service-pool context with the transaction runner", async () => {
    const context = await datesEventsContext();
    expect(context.db).toBe(db);
    expect(context.events.db).toBe(db);
    expect(context.events.withTransaction).toBe(mocks.runInTransaction);
  });

  it("requires an active module and a grant for the caller", async () => {
    await expect(hasDatesAccess(USER)).resolves.toBe(true);
    expect(mocks.moduleScopesForCaller).toHaveBeenCalledWith(
      { db },
      { kind: "session", userId: USER.id, role: USER.role },
      "dates",
    );

    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(hasDatesAccess(USER)).resolves.toBe(false);
  });
});

describe("loadDatesUpcoming", () => {
  it("returns null without access and reads no event", async () => {
    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(loadDatesUpcoming(USER)).resolves.toBeNull();
    expect(mocks.upcomingEvents).not.toHaveBeenCalled();
  });

  it("reads every upcoming event through the use case by default", async () => {
    const events = [event()];
    mocks.upcomingEvents.mockResolvedValue(events);
    await expect(loadDatesUpcoming(USER)).resolves.toEqual(events);
    expect(mocks.upcomingEvents).toHaveBeenCalledWith(
      expect.objectContaining({ db }),
      USER.id,
      {},
    );
  });

  it("keeps an explicit day window when one is passed", async () => {
    const events = [event()];
    mocks.upcomingEvents.mockResolvedValue(events);
    await expect(loadDatesUpcoming(USER, 30)).resolves.toEqual(events);
    expect(mocks.upcomingEvents).toHaveBeenCalledWith(
      expect.objectContaining({ db }),
      USER.id,
      { days: 30 },
    );
  });
});

describe("loadDatesCalendar", () => {
  it("lists the events occupying the month's calendar bounds", async () => {
    const events = [event()];
    mocks.listEvents.mockResolvedValue(events);
    await expect(loadDatesCalendar(USER, "2026-04")).resolves.toEqual(events);
    expect(mocks.listEvents).toHaveBeenCalledWith(
      expect.objectContaining({ db }),
      USER.id,
      { from: "2026-04-01", to: "2026-04-30" },
    );
  });

  it("returns null without access", async () => {
    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(loadDatesCalendar(USER, "2026-04")).resolves.toBeNull();
    expect(mocks.listEvents).not.toHaveBeenCalled();
  });
});

describe("loadDatesEventDetail", () => {
  it("returns the event and resolves the last editor's display name", async () => {
    mocks.getEvent.mockResolvedValue(event());
    const detail = await loadDatesEventDetail(USER, EVENT_ID);
    expect(detail?.event.title).toBe("Cumple");
    expect(detail?.editorName).toBe("Luis");
    expect(db.query).toHaveBeenCalledWith(
      "select display_name from public.profiles where id = $1",
      [OTHER.id],
    );
  });

  it("answers null for an event outside the caller's audience", async () => {
    mocks.getEvent.mockRejectedValue(new EventsDomainError("not_found", "event not found"));
    await expect(loadDatesEventDetail(USER, EVENT_ID)).resolves.toBeNull();
  });

  it("returns null without access before reading the event", async () => {
    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(loadDatesEventDetail(USER, EVENT_ID)).resolves.toBeNull();
    expect(mocks.getEvent).not.toHaveBeenCalled();
  });
});

describe("loadDatesCreateContext", () => {
  it("reads the settings and the endpoint-08 candidates only with access", async () => {
    const context = await loadDatesCreateContext(USER);
    expect(context?.settings.maxReminders).toBe(5);
    expect(context?.candidates).toEqual([
      { id: "u-1", displayName: "Ana" },
      { id: "u-2", displayName: "Luis" },
    ]);
    expect(context?.event).toBeNull();
    expect(context?.isCreator).toBe(true);
    expect(mocks.readEventsFormSettings).toHaveBeenCalledWith(db);
    expect(mocks.participantCandidates).toHaveBeenCalledWith(
      expect.objectContaining({ db }),
      {},
    );
  });

  it("does not read candidates without access", async () => {
    mocks.moduleScopesForCaller.mockResolvedValue(null);
    await expect(loadDatesCreateContext(USER)).resolves.toBeNull();
    expect(mocks.participantCandidates).not.toHaveBeenCalled();
  });
});

describe("loadDatesEditContext", () => {
  it("offers the participant candidates to the creator", async () => {
    mocks.getEvent.mockResolvedValue(event({ created_by: USER.id }));
    const context = await loadDatesEditContext(USER, EVENT_ID);
    expect(context?.isCreator).toBe(true);
    expect(context?.event?.id).toBe(EVENT_ID);
    expect(mocks.participantCandidates).toHaveBeenCalledTimes(1);
  });

  it("does not offer participant candidates to a non-creator audience", async () => {
    mocks.getEvent.mockResolvedValue(event({ created_by: USER.id }));
    const context = await loadDatesEditContext(OTHER, EVENT_ID);
    expect(context?.isCreator).toBe(false);
    expect(context?.candidates).toEqual([]);
    expect(mocks.participantCandidates).not.toHaveBeenCalled();
  });

  it("answers null for an event the caller cannot see", async () => {
    mocks.getEvent.mockRejectedValue(new EventsDomainError("not_found", "event not found"));
    await expect(loadDatesEditContext(USER, EVENT_ID)).resolves.toBeNull();
  });
});
