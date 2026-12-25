import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  redirect: vi.fn(),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  hasDatesAccess: vi.fn(),
  datesEventsContext: vi.fn(),
  readEventsFormSettings: vi.fn(),
  createEventCase: vi.fn(),
  updateEventCase: vi.fn(),
  deleteEventCase: vi.fn(),
  leaveEventCase: vi.fn(),
  getEventCase: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/dates", () => ({
  hasDatesAccess: mocks.hasDatesAccess,
  datesEventsContext: mocks.datesEventsContext,
}));
vi.mock("@/lib/dates-cases", () => ({
  createEventCase: mocks.createEventCase,
  updateEventCase: mocks.updateEventCase,
  deleteEventCase: mocks.deleteEventCase,
  leaveEventCase: mocks.leaveEventCase,
  getEventCase: mocks.getEventCase,
}));
vi.mock("@027apps/dates/panel.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/dates/panel.js")>();
  return { ...actual, readEventsFormSettings: mocks.readEventsFormSettings };
});

import {
  createEventAction,
  deleteEventAction,
  leaveEventAction,
  updateEventAction,
  type DatesActionState,
} from "./actions";

const USER = {
  id: "u-1",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const EVENT_ID = "10000000-0000-4000-8000-000000000001";
const INITIAL: DatesActionState = { status: "idle" };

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
    last_edited_by: USER.id,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function form(fields: Record<string, string | string[]> = {}): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      for (const item of value) data.append(key, item);
    } else {
      data.set(key, value);
    }
  }
  return data;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.hasDatesAccess.mockResolvedValue(true);
  mocks.datesEventsContext.mockResolvedValue({ events: {}, db: {} });
  mocks.readEventsFormSettings.mockResolvedValue({
    tz: "Europe/Madrid",
    maxReminders: 5,
    defaultReminderValue: 1,
    defaultReminderUnit: "days",
  });
  mocks.createEventCase.mockResolvedValue({ event: { id: "new-event-id" } });
  mocks.updateEventCase.mockResolvedValue({ event: event() });
  mocks.deleteEventCase.mockResolvedValue({ deleted: true });
  mocks.leaveEventCase.mockResolvedValue({ left: true });
  mocks.getEventCase.mockResolvedValue({ event: event() });
});

describe("createEventAction", () => {
  it("creates a coherent all-day event through the shared use case and opens it", async () => {
    await expect(
      createEventAction(
        INITIAL,
        form({
          kind: "reminder",
          title: "Dentist",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          endsOn: "",
          reminder_value: ["", "2"],
          reminder_unit: ["days", "days"],
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates/new-event-id");

    expect(mocks.createEventCase).toHaveBeenCalledWith(
      expect.objectContaining({ events: {} }),
      expect.objectContaining({
        userId: USER.id,
        body: expect.objectContaining({
          title: "Dentist",
          kind: "reminder",
          allDay: true,
          startsOn: "2026-04-12",
          endsOn: null,
          reminders: [{ value: 2, unit: "days" }],
        }),
      }),
    );
    const body = mocks.createEventCase.mock.calls[0][1].body as Record<string, unknown>;
    expect(body).not.toHaveProperty("startsAt");
    expect(body).not.toHaveProperty("endsAt");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("builds the UTC instants of a timed shape in the instance timezone", async () => {
    await expect(
      createEventAction(
        INITIAL,
        form({
          kind: "reminder",
          title: "Lunch",
          timeShape: "timed",
          startsDate: "2026-04-12",
          startsTime: "09:00",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates/new-event-id");

    const body = mocks.createEventCase.mock.calls[0][1].body as Record<string, unknown>;
    expect(body.allDay).toBe(false);
    expect(body.startsAt).toBe("2026-04-12T07:00:00.000Z");
    expect(body).not.toHaveProperty("endsAt");
    expect(body).not.toHaveProperty("startsOn");
  });

  it("builds a timed range with both instants", async () => {
    await expect(
      createEventAction(
        INITIAL,
        form({
          kind: "reminder",
          title: "Trip",
          timeShape: "range",
          startsDate: "2026-04-12",
          startsTime: "09:00",
          endsDate: "2026-04-12",
          endsTime: "11:30",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates/new-event-id");

    const body = mocks.createEventCase.mock.calls[0][1].body as Record<string, unknown>;
    expect(body.startsAt).toBe("2026-04-12T07:00:00.000Z");
    expect(body.endsAt).toBe("2026-04-12T09:30:00.000Z");
  });

  it("rejects an incoherent time shape before calling the use case", async () => {
    const state = await createEventAction(
      INITIAL,
      form({
        kind: "reminder",
        title: "Mixed",
        timeShape: "all_day",
        startsOn: "2026-04-12",
        startsTime: "09:00",
      }),
    );
    expect(state).toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.createEventCase).not.toHaveBeenCalled();
  });

  it("rejects a range whose end is not after its start", async () => {
    const state = await createEventAction(
      INITIAL,
      form({
        kind: "reminder",
        title: "Backwards",
        timeShape: "range",
        startsDate: "2026-04-12",
        startsTime: "11:00",
        endsDate: "2026-04-12",
        endsTime: "10:00",
      }),
    );
    expect(state).toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.createEventCase).not.toHaveBeenCalled();
  });

  it("rejects repeated or excessive reminders before the use case", async () => {
    const duplicate = await createEventAction(
      INITIAL,
      form({
        kind: "reminder",
        title: "Remind me",
        timeShape: "all_day",
        startsOn: "2026-04-12",
        reminder_value: ["2", "2"],
        reminder_unit: ["days", "days"],
      }),
    );
    expect(duplicate).toEqual({ status: "error", failure: "validation_failed" });

    const tooMany = await createEventAction(
      INITIAL,
      form({
        kind: "reminder",
        title: "Remind me",
        timeShape: "all_day",
        startsOn: "2026-04-12",
        reminder_value: ["1", "2", "3", "4", "5", "6"],
        reminder_unit: ["days", "days", "days", "days", "days", "days"],
      }),
    );
    expect(tooMany).toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.createEventCase).not.toHaveBeenCalled();
  });

  it("requires an annual event to be all-day", async () => {
    const state = await createEventAction(
      INITIAL,
      form({
        kind: "birthday",
        title: "Ana",
        timeShape: "timed",
        startsDate: "2026-04-12",
        startsTime: "09:00",
      }),
    );
    expect(state).toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.createEventCase).not.toHaveBeenCalled();
  });

  it("refuses to write without module access or while writes are blocked", async () => {
    mocks.hasDatesAccess.mockResolvedValue(false);
    const forbidden = await createEventAction(
      INITIAL,
      form({ kind: "reminder", title: "x", timeShape: "all_day", startsOn: "2026-04-12" }),
    );
    expect(forbidden).toEqual({ status: "error", failure: "forbidden" });

    mocks.hasDatesAccess.mockResolvedValue(true);
    mocks.appWriteBlock.mockResolvedValue("maintenance");
    const maintenance = await createEventAction(
      INITIAL,
      form({ kind: "reminder", title: "x", timeShape: "all_day", startsOn: "2026-04-12" }),
    );
    expect(maintenance).toEqual({ status: "error", failure: "maintenance" });
    expect(mocks.createEventCase).not.toHaveBeenCalled();
  });
});

describe("updateEventAction", () => {
  it("edits any audience's event and sends participants only when the form asks", async () => {
    await expect(
      updateEventAction(
        INITIAL,
        form({
          event: EVENT_ID,
          title: "Dinner",
          timeShape: "all_day",
          startsOn: "2026-04-13",
          notes: "Bring wine",
          reminder_value: ["1"],
          reminder_unit: ["hours"],
        }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/dates/${EVENT_ID}`);

    expect(mocks.updateEventCase).toHaveBeenCalledWith(
      expect.objectContaining({ events: {} }),
      expect.objectContaining({
        userId: USER.id,
        eventId: EVENT_ID,
        body: expect.objectContaining({
          title: "Dinner",
          allDay: true,
          startsOn: "2026-04-13",
          notes: "Bring wine",
          reminders: [{ value: 1, unit: "hours" }],
        }),
      }),
    );
    const body = mocks.updateEventCase.mock.calls[0][1].body as Record<string, unknown>;
    expect(body).not.toHaveProperty("participants");
  });

  it("sends participant changes from the creator's selector", async () => {
    const participantId = "44444444-4444-4444-8444-444444444444";
    await expect(
      updateEventAction(
        INITIAL,
        form({
          event: EVENT_ID,
          title: "Dinner",
          timeShape: "all_day",
          startsOn: "2026-04-13",
          participants_form: "1",
          participant_user: [participantId],
          participant_free: "Abuela",
        }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/dates/${EVENT_ID}`);

    const body = mocks.updateEventCase.mock.calls[0][1].body as Record<string, unknown>;
    expect(body.participants).toEqual([
      { user_id: participantId },
      { display_name: "Abuela" },
    ]);
  });

  it("edits title and reminders of a source without sending any date field", async () => {
    mocks.getEventCase.mockResolvedValue({
      event: event({
        kind: "source",
        source: { moduleKey: "papers", recordId: "doc-1", field: "expires_on" },
      }),
    });
    await expect(
      updateEventAction(
        INITIAL,
        form({
          event: EVENT_ID,
          title: "Passport",
          reminder_value: ["3"],
          reminder_unit: ["days"],
        }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/dates/${EVENT_ID}`);

    const body = mocks.updateEventCase.mock.calls[0][1].body as Record<string, unknown>;
    expect(body).toEqual({
      title: "Passport",
      reminders: [{ value: 3, unit: "days" }],
    });
  });

  it("rejects any date field on a source with source_managed", async () => {
    mocks.getEventCase.mockResolvedValue({
      event: event({
        kind: "source",
        source: { moduleKey: "papers", recordId: "doc-1", field: "expires_on" },
      }),
    });
    const state = await updateEventAction(
      INITIAL,
      form({
        event: EVENT_ID,
        title: "Passport",
        timeShape: "timed",
        startsDate: "2026-04-12",
        startsTime: "09:00",
      }),
    );
    expect(state).toEqual({ status: "error", failure: "source_managed" });
    expect(mocks.updateEventCase).not.toHaveBeenCalled();
  });

  it("rejects a malformed id and reports a missing event", async () => {
    const malformed = await updateEventAction(
      INITIAL,
      form({ event: "not-a-uuid", title: "x" }),
    );
    expect(malformed).toEqual({ status: "error", failure: "failed" });
    expect(mocks.getEventCase).not.toHaveBeenCalled();

    mocks.getEventCase.mockRejectedValue(new EventsDomainError("not_found", "not found"));
    const missing = await updateEventAction(
      INITIAL,
      form({ event: EVENT_ID, title: "x", timeShape: "all_day", startsOn: "2026-04-12" }),
    );
    expect(missing).toEqual({ status: "error", failure: "not_found" });
  });
});

describe("Dates list context in server actions", () => {
  it("keeps the calendar month when creating and editing an event", async () => {
    await expect(
      createEventAction(
        INITIAL,
        form({
          kind: "reminder",
          title: "Dentist",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          return_tab: "calendar",
          return_month: "2026-04",
        }),
      ),
    ).rejects.toThrow(
      "NEXT_REDIRECT:/app/dates/new-event-id?tab=calendar&month=2026-04",
    );
    await expect(
      updateEventAction(
        INITIAL,
        form({
          event: EVENT_ID,
          title: "Dentist",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          return_tab: "calendar",
          return_month: "2026-04",
        }),
      ),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/app/dates/${EVENT_ID}?tab=calendar&month=2026-04`,
    );
  });

  it("returns to the same calendar month after deleting or leaving", async () => {
    await expect(
      deleteEventAction(
        INITIAL,
        form({ event: EVENT_ID, return_tab: "calendar", return_month: "2026-04" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates?tab=calendar&month=2026-04");
    await expect(
      leaveEventAction(
        INITIAL,
        form({ event: EVENT_ID, return_tab: "calendar", return_month: "2026-04" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates?tab=calendar&month=2026-04");
  });

  it("drops a forged month instead of redirecting to an arbitrary URL", async () => {
    await expect(
      deleteEventAction(
        INITIAL,
        form({ event: EVENT_ID, return_tab: "calendar", return_month: "//evil" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates?tab=calendar");
  });
});

describe("deleteEventAction", () => {
  it("deletes any audience's event and returns to the upcoming screen", async () => {
    await expect(
      deleteEventAction(INITIAL, form({ event: EVENT_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates");
    expect(mocks.deleteEventCase).toHaveBeenCalledWith(
      expect.objectContaining({ events: {} }),
      expect.objectContaining({ userId: USER.id, eventId: EVENT_ID }),
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports a malformed id without touching the event", async () => {
    const state = await deleteEventAction(INITIAL, form({ event: "bad" }));
    expect(state).toEqual({ status: "error", failure: "failed" });
    expect(mocks.deleteEventCase).not.toHaveBeenCalled();
  });
});

describe("leaveEventAction", () => {
  it("lets a participant leave and returns to the list", async () => {
    await expect(
      leaveEventAction(INITIAL, form({ event: EVENT_ID })),
    ).rejects.toThrow("NEXT_REDIRECT:/app/dates");
    expect(mocks.leaveEventCase).toHaveBeenCalledWith(
      expect.objectContaining({ events: {} }),
      expect.objectContaining({ userId: USER.id, eventId: EVENT_ID }),
    );
  });

  it("surfaces the creator's domain error owner_cannot_leave", async () => {
    mocks.leaveEventCase.mockRejectedValue(
      new EventsDomainError("owner_cannot_leave", "the event owner cannot leave"),
    );
    const state = await leaveEventAction(INITIAL, form({ event: EVENT_ID }));
    expect(state).toEqual({ status: "error", failure: "owner_cannot_leave" });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("refuses without module access", async () => {
    mocks.hasDatesAccess.mockResolvedValue(false);
    const state = await leaveEventAction(INITIAL, form({ event: EVENT_ID }));
    expect(state).toEqual({ status: "error", failure: "forbidden" });
    expect(mocks.leaveEventCase).not.toHaveBeenCalled();
  });
});
