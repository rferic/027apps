import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";

const requirePanelMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const revalidatePathMock = vi.fn();
const getInfraMock = vi.fn();
const runInTransactionMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidatePathMock(path),
}));
vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (role: string) => requirePanelMock(role),
}));
vi.mock("@/lib/api/door", () => ({
  getInfra: () => getInfraMock(),
  runInTransaction: (fn: (db: unknown) => Promise<unknown>) => runInTransactionMock(fn),
}));
vi.mock("@/lib/dates-cases", () => ({
  listEventsCase: vi.fn(),
  upcomingEventsCase: vi.fn(),
  participantCandidatesCase: vi.fn(),
  getEventCase: vi.fn(),
  createEventCase: vi.fn(),
  updateEventCase: vi.fn(),
  deleteEventCase: vi.fn(),
  leaveEventCase: vi.fn(),
}));

import * as cases from "@/lib/dates-cases";
import { createEventAction, deleteEventAction, leaveEventAction, updateEventAction } from "./dates-actions";

const OWNER = "33333333-3333-4333-8333-333333333333";
const PARTICIPANT = "44444444-4444-4444-8444-444444444444";
const EVENT = "10000000-0000-4000-8000-000000000001";
const ADMIN = {
  user: { id: OWNER, email: "ana@example.com", displayName: "Ana", role: "admin" as const },
};
const PARTICIPANT_ADMIN = {
  user: { id: PARTICIPANT, email: "luis@example.com", displayName: "Luis", role: "admin" as const },
};

interface SettingsDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

let settingsDb: SettingsDb;

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: EVENT,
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
    created_by: OWNER,
    last_edited_by: OWNER,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const entry of Array.isArray(value) ? value : [value]) data.append(key, entry);
  }
  return data;
}

async function redirected(run: () => Promise<void>): Promise<string> {
  try {
    await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("NEXT_REDIRECT:")) return message.slice("NEXT_REDIRECT:".length);
    throw error;
  }
  throw new Error("expected the action to redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  requirePanelMock.mockResolvedValue(ADMIN);
  settingsDb = {
    async query(sql: string) {
      expect(sql).toContain("from public.settings");
      return {
        rows: [
          { key: "localization.timezone", value: "Europe/Madrid" },
          { key: "dates.max_reminders", value: 5 },
          { key: "dates.default_reminder_value", value: 1 },
          { key: "dates.default_reminder_unit", value: "days" },
        ],
      };
    },
  };
  getInfraMock.mockResolvedValue({ settingsDeps: { db: settingsDb } });
  runInTransactionMock.mockImplementation(async (fn: (db: unknown) => Promise<unknown>) => fn(settingsDb));
  vi.mocked(cases.createEventCase).mockResolvedValue({ event: event() });
  vi.mocked(cases.updateEventCase).mockResolvedValue({ event: event() });
  vi.mocked(cases.deleteEventCase).mockResolvedValue({ deleted: true });
  vi.mocked(cases.leaveEventCase).mockResolvedValue({ left: true });
  vi.mocked(cases.getEventCase).mockResolvedValue({ event: event() });
});

describe("dates panel actions gate", () => {
  it("repeats the panel session gate on every write", async () => {
    requirePanelMock.mockResolvedValue({ denied: true, user: ADMIN.user });

    expect(await redirected(() => createEventAction(form({ title: "Cumple" })))).toBe(
      "/panel/dates?error=forbidden",
    );
    expect(await redirected(() => updateEventAction(form({ event: EVENT, title: "Cumple" })))).toBe(
      "/panel/dates?error=forbidden",
    );
    expect(await redirected(() => deleteEventAction(form({ event: EVENT })))).toBe(
      "/panel/dates?error=forbidden",
    );
    expect(await redirected(() => leaveEventAction(form({ event: EVENT })))).toBe(
      "/panel/dates?error=forbidden",
    );
    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(cases.createEventCase).not.toHaveBeenCalled();
    expect(cases.updateEventCase).not.toHaveBeenCalled();
    expect(cases.deleteEventCase).not.toHaveBeenCalled();
    expect(cases.leaveEventCase).not.toHaveBeenCalled();
  });
});

describe("createEventAction", () => {
  it("parses a timed event with the shared rules and redirects to its detail", async () => {
    const url = await redirected(() =>
      createEventAction(
        form({
          title: "Cena",
          kind: "reminder",
          timeShape: "timed",
          startsDate: "2026-04-12",
          startsTime: "19:00",
          notes: "",
          reminder_value: ["1", ""],
          reminder_unit: ["days", "days"],
          participant_user: [PARTICIPANT],
          participant_free: "Abuela",
        }),
      ),
    );
    expect(url).toBe(`/panel/dates?event=${EVENT}&ok=created`);
    expect(cases.createEventCase).toHaveBeenCalledWith(
      expect.objectContaining({
        events: expect.objectContaining({ db: settingsDb, withTransaction: expect.any(Function) }),
      }),
      {
        userId: OWNER,
        body: {
          title: "Cena",
          kind: "reminder",
          allDay: false,
          startsAt: "2026-04-12T17:00:00.000Z",
          notes: null,
          reminders: [{ value: 1, unit: "days" }],
          participants: [{ user_id: PARTICIPANT }, { display_name: "Abuela" }],
        },
      },
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/dates");
  });

  it("accepts a create with no reminders and pairs multiple reminder rows in order", async () => {
    await redirected(() =>
      createEventAction(
        form({ title: "Cumple", kind: "reminder", timeShape: "all_day", startsOn: "2026-04-12" }),
      ),
    );
    expect(vi.mocked(cases.createEventCase).mock.calls[0]![1].body.reminders).toEqual([]);
    vi.mocked(cases.createEventCase).mockClear();

    await redirected(() =>
      createEventAction(
        form({
          title: "Cumple",
          kind: "reminder",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          reminder_value: ["1", "3"],
          reminder_unit: ["hours", "days"],
        }),
      ),
    );
    expect(vi.mocked(cases.createEventCase).mock.calls[0]![1].body.reminders).toEqual([
      { value: 1, unit: "hours" },
      { value: 3, unit: "days" },
    ]);
  });

  it("redirects back to the form with the validation code and creates nothing", async () => {
    const url = await redirected(() =>
      createEventAction(
        form({
          title: "Cumple",
          kind: "birthday",
          timeShape: "timed",
          startsDate: "2026-04-12",
          startsTime: "09:00",
        }),
      ),
    );
    expect(url).toBe("/panel/dates?new=1&error=validation_failed");
    expect(cases.createEventCase).not.toHaveBeenCalled();
  });

  it("maps a domain failure from the use case to the error code", async () => {
    vi.mocked(cases.createEventCase).mockRejectedValue(
      new EventsDomainError("validation_failed", "reminder offset is already in the past"),
    );
    const url = await redirected(() =>
      createEventAction(
        form({ title: "Cumple", kind: "reminder", timeShape: "all_day", startsOn: "2026-04-12" }),
      ),
    );
    expect(url).toBe("/panel/dates?new=1&error=validation_failed");
  });
});

describe("updateEventAction", () => {
  it("edits any audience's event and keeps date fields off a source projection", async () => {
    vi.mocked(cases.getEventCase).mockResolvedValue({
      event: event({
        kind: "source",
        source: { moduleKey: "papers", recordId: "doc-42", field: "expires_on" },
      }),
    });
    const url = await redirected(() =>
      updateEventAction(
        form({
          event: EVENT,
          title: "Pasaporte",
          notes: "",
          reminder_value: ["2"],
          reminder_unit: ["days"],
        }),
      ),
    );
    expect(url).toBe(`/panel/dates?event=${EVENT}&ok=updated`);
    expect(cases.updateEventCase).toHaveBeenCalledWith(expect.anything(), {
      userId: OWNER,
      eventId: EVENT,
      body: {
        title: "Pasaporte",
        notes: null,
        reminders: [{ value: 2, unit: "days" }],
      },
    });
  });

  it("rejects a date edit of a source with source_managed before writing", async () => {
    vi.mocked(cases.getEventCase).mockResolvedValue({
      event: event({
        kind: "source",
        source: { moduleKey: "papers", recordId: "doc-42", field: "expires_on" },
      }),
    });
    const url = await redirected(() =>
      updateEventAction(
        form({ event: EVENT, title: "Pasaporte", timeShape: "all_day", startsOn: "2026-04-13" }),
      ),
    );
    expect(url).toBe(`/panel/dates?edit=${EVENT}&error=source_managed`);
    expect(cases.updateEventCase).not.toHaveBeenCalled();
  });

  it("lets a participant edit title/time/reminders without replacing participants", async () => {
    requirePanelMock.mockResolvedValue(PARTICIPANT_ADMIN);
    vi.mocked(cases.getEventCase).mockResolvedValue({
      event: event({
        id: EVENT,
        title: "Shared dinner",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
        participants: [{ id: "p1", displayName: "Luis", userId: PARTICIPANT, sortOrder: 0 }],
      }),
    });
    await redirected(() =>
      updateEventAction(
        form({
          event: EVENT,
          title: "Shared dinner",
          timeShape: "timed",
          startsDate: "2026-04-12",
          startsTime: "19:30",
          notes: "",
          reminder_value: [""],
          reminder_unit: ["days"],
        }),
      ),
    );
    const call = vi.mocked(cases.updateEventCase).mock.calls[0]![1];
    expect(call.userId).toBe(PARTICIPANT);
    expect(call.body).toMatchObject({
      title: "Shared dinner",
      allDay: false,
      startsAt: "2026-04-12T17:30:00.000Z",
      reminders: [],
    });
    expect(call.body).not.toHaveProperty("participants");
  });

  it("lets the creator replace participants", async () => {
    vi.mocked(cases.getEventCase).mockResolvedValue({ event: event() });
    await redirected(() =>
      updateEventAction(
        form({
          event: EVENT,
          title: "Cumple",
          timeShape: "all_day",
          startsOn: "2026-04-12",
          notes: "",
          reminders: [],
          participants_form: "1",
          participant_user: [PARTICIPANT],
          participant_free: "Abuela, Tío",
        }),
      ),
    );
    const call = vi.mocked(cases.updateEventCase).mock.calls[0]![1];
    expect(call.body.participants).toEqual([
      { user_id: PARTICIPANT },
      { display_name: "Abuela" },
      { display_name: "Tío" },
    ]);
  });
});

describe("deleteEventAction and leaveEventAction", () => {
  it("deletes an event for any audience and returns to the list it came from", async () => {
    const url = await redirected(() =>
      deleteEventAction(form({ event: EVENT, returnTo: "upcoming" })),
    );
    expect(url).toBe("/panel/dates/upcoming?ok=deleted");
    expect(cases.deleteEventCase).toHaveBeenCalledWith(expect.anything(), {
      userId: OWNER,
      eventId: EVENT,
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/dates");
    expect(revalidatePathMock).toHaveBeenCalledWith("/panel/dates/upcoming");
  });

  it("lets a participant leave and maps a non-participant refusal", async () => {
    requirePanelMock.mockResolvedValue(PARTICIPANT_ADMIN);
    let url = await redirected(() => leaveEventAction(form({ event: EVENT })));
    expect(url).toBe("/panel/dates?ok=left");
    expect(cases.leaveEventCase).toHaveBeenCalledWith(expect.anything(), {
      userId: PARTICIPANT,
      eventId: EVENT,
    });

    vi.mocked(cases.leaveEventCase).mockRejectedValueOnce(
      new EventsDomainError("not_found", "not a participant"),
    );
    url = await redirected(() => leaveEventAction(form({ event: EVENT })));
    expect(url).toBe(`/panel/dates?event=${EVENT}&error=not_found`);
  });

  it("surfaces the owner_cannot_leave domain error when the creator tries to leave", async () => {
    vi.mocked(cases.leaveEventCase).mockRejectedValue(
      new EventsDomainError("owner_cannot_leave", "the event owner cannot leave"),
    );
    const url = await redirected(() => leaveEventAction(form({ event: EVENT })));
    expect(url).toBe(`/panel/dates?event=${EVENT}&error=owner_cannot_leave`);
  });

  it("maps a failed delete to an error code on the same page", async () => {
    vi.mocked(cases.deleteEventCase).mockRejectedValue(
      new EventsDomainError("not_found", "event not found"),
    );
    const url = await redirected(() => deleteEventAction(form({ event: EVENT })));
    expect(url).toBe("/panel/dates?error=not_found");
  });

  it("rejects a missing event id without calling the use case", async () => {
    expect(await redirected(() => updateEventAction(form({ title: "x" })))).toBe(
      "/panel/dates?error=validation_failed",
    );
    expect(await redirected(() => deleteEventAction(form({})))).toBe(
      "/panel/dates?error=validation_failed",
    );
    expect(await redirected(() => leaveEventAction(form({})))).toBe(
      "/panel/dates?error=validation_failed",
    );
    expect(cases.updateEventCase).not.toHaveBeenCalled();
    expect(cases.deleteEventCase).not.toHaveBeenCalled();
    expect(cases.leaveEventCase).not.toHaveBeenCalled();
  });
});
