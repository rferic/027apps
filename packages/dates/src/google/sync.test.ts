import { describe, expect, it } from "vitest";
import { eventSyncHash } from "./mapping";
import { syncNowForUser, runDueGoogleSyncs, type GoogleSyncDeps } from "./sync";
import { connectionEncryptionSlot } from "./tokens";
import { FakeGooglePort, MemoryGoogleStore, testEncryption } from "./test-helpers";
import { GoogleApiError } from "./types";

const USER = "11111111-1111-4111-8111-111111111111";
const USER2 = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-22T10:00:00.000Z");

interface SetupResult {
  store: MemoryGoogleStore;
  port: FakeGooglePort;
  deps: GoogleSyncDeps;
}

async function setup(): Promise<SetupResult> {
  const store = new MemoryGoogleStore();
  const port = new FakeGooglePort();
  const encryption = testEncryption();
  const refreshTokenEncrypted = (await encryption.encrypt(
    "refresh-token-1",
    connectionEncryptionSlot(USER),
  ))!;
  store.seedConnection({ userId: USER, refreshTokenEncrypted });
  return {
    store,
    port,
    deps: {
      store,
      port,
      encryption,
      clientId: "cid",
      clientSecret: "sec",
      now: () => NOW,
    },
  };
}

function linkFor(store: MemoryGoogleStore, userId: string) {
  return store.links.filter((link) => link.userId === userId);
}

describe("Google sync: Dates → Google", () => {
  it("creates a Google event once, stores its link and suppresses the echo on the next tick", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({
      createdBy: USER,
      title: "Dinner",
      startsAt: "2027-01-10T18:00:00.000Z",
      tz: "Europe/Madrid",
      notes: "Bring wine",
      reminderSpec: [{ value: 1, unit: "days" }],
    });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });

    const first = await syncNowForUser(deps, USER);
    expect(first).toMatchObject({ status: "synced", pushed: 1, pulled: 0, deleted: 0 });
    expect(port.writes).toHaveLength(1);
    expect(port.writes[0]).toMatchObject({
      op: "insert",
      calendarId: "primary",
      input: {
        summary: "Dinner",
        description: "Bring wine",
        start: { dateTime: "2027-01-10T18:00:00.000Z", timeZone: "Europe/Madrid" },
        end: { dateTime: "2027-01-10T19:00:00.000Z", timeZone: "Europe/Madrid" },
        reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 1440 }] },
      },
    });
    const links = linkFor(store, USER);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ eventId: event.id, googleEventId: "google-1" });
    expect((await store.loadConnectionByUser(USER))!.syncToken).toBe("sync-1");
    expect((await store.loadConnectionByUser(USER))!.lastSyncAt).toBe(NOW.toISOString());

    const second = await syncNowForUser(deps, USER);
    expect(second).toMatchObject({ status: "synced", pushed: 0, pulled: 0 });
    expect(port.writes).toHaveLength(1);
    expect(linkFor(store, USER)).toHaveLength(1);
  });

  it("pushes a yearly birthday as a yearly all-day Google recurrence", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({
      createdBy: USER,
      title: "Mum's birthday",
      kind: "birthday",
      recurrence: "yearly",
      allDay: true,
      startsOn: "1962-04-12",
      startsAt: "2027-04-12T07:00:00.000Z",
      reminderSpec: [{ value: 1, unit: "days" }],
    });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome.pushed).toBe(1);
    expect(port.writes[0]!.input).toMatchObject({
      start: { date: "1962-04-12" },
      end: { date: "1962-04-13" },
      recurrence: ["RRULE:FREQ=YEARLY"],
    });
  });

  it("patches a linked event when the local edit is newer", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({
      createdBy: USER,
      title: "Dinner",
      lastEditedAt: "2026-12-20T10:00:00.000Z",
    });
    const link = store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g1",
      syncedHash: eventSyncHash(event),
      googleUpdatedAt: "2026-12-20T10:00:00.000Z",
    });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
    port.addEvent({
      id: "g1",
      summary: "Dinner",
      start: { dateTime: "2027-01-10T18:00:00.000Z", timeZone: "Europe/Madrid" },
      end: { dateTime: "2027-01-10T19:00:00.000Z", timeZone: "Europe/Madrid" },
      updated: "2026-12-20T10:00:00.000Z",
    });
    event.title = "Dinner moved";
    event.lastEditedAt = "2026-12-22T12:00:00.000Z";
    event.updatedAt = "2026-12-22T12:00:00.000Z";

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 1, pulled: 0 });
    expect(port.writes).toHaveLength(1);
    expect(port.writes[0]).toMatchObject({ op: "patch", eventId: "g1", input: { summary: "Dinner moved" } });
    expect(linkFor(store, USER)[0]!.syncedHash).toBe(eventSyncHash(event));
  });

  it("deletes the Google event and tombstones the link when the local event is archived", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Gone" });
    store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g1",
      syncedHash: eventSyncHash(event),
    });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
    port.addEvent({
      id: "g1",
      summary: "Gone",
      start: { dateTime: "2027-01-10T18:00:00.000Z" },
      end: { dateTime: "2027-01-10T19:00:00.000Z" },
    });
    event.archivedAt = "2026-12-22T09:00:00.000Z";

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, pulled: 0, deleted: 1 });
    expect(port.writes).toContainEqual({ op: "delete", calendarId: "primary", eventId: "g1" });
    expect(linkFor(store, USER)[0]!.deletedAt).toBe(NOW.toISOString());
    expect(store.selections).toHaveLength(0);
  });

  it("never pushes an owned event without an explicit selection", async () => {
    const { store, port, deps } = await setup();
    store.seedEvent({
      createdBy: USER,
      title: "Not selected",
      kind: "source",
      startsAt: "2027-01-10T18:00:00.000Z",
    });

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, pulled: 0, deleted: 0 });
    expect(port.writes).toHaveLength(0);
    expect(linkFor(store, USER)).toHaveLength(0);
  });

  it("lets a participant sync a shared event to their own calendar with separate links per user", async () => {
    const { store, port, deps } = await setup();
    const encryption = testEncryption();
    const secondRefresh = (await encryption.encrypt(
      "refresh-token-2",
      connectionEncryptionSlot(USER2),
    ))!;
    store.seedConnection({
      userId: USER2,
      refreshTokenEncrypted: secondRefresh,
      calendarId: "ana@example.com",
      calendarSummary: "Ana",
    });
    const shared = store.seedEvent({
      createdBy: OTHER,
      title: "Shared dinner",
      startsAt: "2027-01-10T20:00:00.000Z",
      participantIds: [USER, USER2],
    });
    store.seedSelection({ userId: USER, eventId: shared.id, calendarId: "primary" });
    store.seedSelection({
      userId: USER2,
      eventId: shared.id,
      calendarId: "family@group.calendar.google.com",
      calendarSummary: "Family",
    });

    const first = await syncNowForUser(deps, USER);
    expect(first).toMatchObject({ status: "synced", pushed: 1 });
    expect(port.writes[0]).toMatchObject({ op: "insert", calendarId: "primary" });
    // Each Google calendar is independent; emulate the fake's per-calendar list.
    port.events.clear();

    const second = await syncNowForUser(deps, USER2);
    expect(second).toMatchObject({ status: "synced", pushed: 1 });
    expect(port.writes[1]).toMatchObject({
      op: "insert",
      calendarId: "family@group.calendar.google.com",
    });
    expect(linkFor(store, USER)).toHaveLength(1);
    expect(linkFor(store, USER2)).toHaveLength(1);
    expect(linkFor(store, USER)[0]!.googleEventId).not.toBe(linkFor(store, USER2)[0]!.googleEventId);
    expect(store.events.size).toBe(1);
  });

  it("moves a selected event to another calendar by deleting the old copy before inserting", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Move me" });
    store.seedLink({
      userId: USER,
      eventId: event.id,
      calendarId: "primary",
      googleEventId: "g-old",
      syncedHash: eventSyncHash(event),
    });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
    port.addEvent({
      id: "g-old",
      summary: "Move me",
      start: { dateTime: "2027-01-10T09:00:00Z" },
      end: { dateTime: "2027-01-10T10:00:00Z" },
    });
    await store.updateSelection(store.selections[0]!.id, {
      calendarId: "family@group.calendar.google.com",
      calendarSummary: "Family",
      updatedAt: NOW.toISOString(),
    });

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 1 });
    expect(port.writes.map((write) => write.op)).toEqual(["delete", "insert"]);
    expect(port.writes[0]).toMatchObject({
      op: "delete",
      calendarId: "primary",
      eventId: "g-old",
    });
    expect(port.writes[1]).toMatchObject({
      op: "insert",
      calendarId: "family@group.calendar.google.com",
    });
    const link = linkFor(store, USER)[0]!;
    expect(link.calendarId).toBe("family@group.calendar.google.com");
    expect(link.googleEventId).not.toBe("g-old");
    expect(link.deletedAt).toBeNull();
  });

  it("removes only the user's Google copy and selection when they leave the shared event", async () => {
    const { store, port, deps } = await setup();
    const shared = store.seedEvent({
      createdBy: OTHER,
      title: "Shared",
      participantIds: [USER],
    });
    store.seedLink({
      userId: USER,
      eventId: shared.id,
      googleEventId: "g-shared",
      syncedHash: eventSyncHash(shared),
    });
    store.seedSelection({ userId: USER, eventId: shared.id, calendarId: "primary" });
    port.addEvent({
      id: "g-shared",
      summary: "Shared",
      start: { dateTime: "2027-01-10T09:00:00Z" },
      end: { dateTime: "2027-01-10T10:00:00Z" },
    });
    store.participants.delete(shared.id);

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, deleted: 1 });
    expect(port.writes).toContainEqual({
      op: "delete",
      calendarId: "primary",
      eventId: "g-shared",
    });
    expect(store.events.get(shared.id)!.archivedAt).toBeNull();
    expect(store.selections).toHaveLength(0);
    expect(linkFor(store, USER)[0]!.deletedAt).toBe(NOW.toISOString());
  });

  it("marks the selection as error when its push fails and recovers on the next tick", async () => {
    const { store, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Retry" });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
    const originalInsert = deps.port.insertEvent.bind(deps.port);
    let fail = true;
    deps.port.insertEvent = async (...args) => {
      if (fail) {
        fail = false;
        throw new GoogleApiError(500, "backendError");
      }
      return originalInsert(...args);
    };
    const failed = await syncNowForUser(deps, USER);
    expect(failed.status).toBe("error");
    expect((await store.loadSelection(USER, event.id))!.state).toBe("error");
    expect((await store.loadSelection(USER, event.id))!.lastError).toBe("google_error_500");
    expect((await store.loadConnectionByUser(USER))!.lastError).toBe("google_error_500");

    const recovered = await syncNowForUser(deps, USER);
    expect(recovered).toMatchObject({ status: "synced", pushed: 1 });
    expect((await store.loadSelection(USER, event.id))!.state).toBe("selected");
    expect((await store.loadSelection(USER, event.id))!.lastError).toBeNull();
  });
});

describe("Google sync: Google → Dates", () => {
  it("imports single all-day ranges, timed ranges and yearly all-day recurrences; skips unsupported and out-of-window", async () => {
    const { store, port, deps } = await setup();
    port.listResponses.push({
      nextSyncToken: "sync-2",
      truncated: false,
      items: [
        {
          id: "g1",
          status: "confirmed",
          summary: "Trip",
          description: "Pack",
          start: { date: "2027-01-02" },
          end: { date: "2027-01-05" },
          reminders: { overrides: [{ method: "popup", minutes: 1440 }, { method: "popup", minutes: 120 }] },
          updated: "2026-12-22T11:00:00.000Z",
        },
        {
          id: "g2",
          status: "confirmed",
          summary: "Call",
          start: { dateTime: "2027-02-01T10:00:00+01:00", timeZone: "Europe/Madrid" },
          end: { dateTime: "2027-02-01T11:30:00+01:00", timeZone: "Europe/Madrid" },
          updated: "2026-12-22T11:00:00.000Z",
        },
        {
          id: "g3",
          status: "confirmed",
          summary: "Birthday",
          start: { date: "1990-04-12" },
          end: { date: "1990-04-13" },
          recurrence: ["RRULE:FREQ=YEARLY"],
          updated: "2026-12-22T11:00:00.000Z",
        },
        {
          id: "g4",
          status: "confirmed",
          summary: "Weekly",
          start: { date: "2027-01-02T10:00:00Z" },
          end: { date: "2027-01-02T11:00:00Z" },
          recurrence: ["RRULE:FREQ=WEEKLY"],
          updated: "2026-12-22T11:00:00.000Z",
        },
        {
          id: "g5",
          status: "confirmed",
          summary: "Ancient",
          start: { date: "2020-01-01" },
          end: { date: "2020-01-02" },
          updated: "2026-12-22T11:00:00.000Z",
        },
        {
          id: "g6",
          status: "confirmed",
          summary: "Exception",
          recurringEventId: "g3",
          start: { date: "2027-04-12" },
          end: { date: "2027-04-13" },
          updated: "2026-12-22T11:00:00.000Z",
        },
      ],
    });

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, pulled: 3 });
    expect(store.events.size).toBe(3);
    const events = (await store.listOwnedEvents(USER));
    const trip = events.find((event) => event.title === "Trip")!;
    expect(trip).toMatchObject({
      kind: "google",
      allDay: true,
      startsOn: "2027-01-02",
      endsOn: "2027-01-04",
      notes: "Pack",
      tz: "Europe/Madrid",
      recurrence: "none",
      reminderSpec: [{ value: 1, unit: "days" }, { value: 2, unit: "hours" }],
    });
    expect(store.reminders.get(trip.id)?.map((row) => row.state)).toContain("scheduled");
    const call = events.find((event) => event.title === "Call")!;
    expect(call).toMatchObject({
      allDay: false,
      startsAt: "2027-02-01T09:00:00.000Z",
      endsAt: "2027-02-01T10:30:00.000Z",
      tz: "Europe/Madrid",
    });
    const birthday = events.find((event) => event.title === "Birthday")!;
    expect(birthday).toMatchObject({
      recurrence: "yearly",
      allDay: true,
      startsOn: "1990-04-12",
      startsAt: "2027-04-12T07:00:00.000Z",
    });
    expect(linkFor(store, USER)).toHaveLength(3);
    expect((await store.listSelections(USER)).map((selection) => selection.calendarId)).toEqual([
      "primary",
      "primary",
      "primary",
    ]);
    expect(port.writes).toHaveLength(0);
  });

  it("applies a newer Google edit to the linked local event and updates the hash", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({
      createdBy: USER,
      title: "Old",
      lastEditedAt: "2026-12-20T10:00:00.000Z",
    });
    const link = store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g1",
      syncedHash: eventSyncHash(event),
      googleUpdatedAt: "2026-12-20T10:00:00.000Z",
    });
    port.addEvent({
      id: "g1",
      summary: "New from Google",
      description: "Updated notes",
      start: { dateTime: "2027-01-11T18:00:00Z", timeZone: "Europe/Madrid" },
      end: { dateTime: "2027-01-11T19:00:00Z", timeZone: "Europe/Madrid" },
      updated: "2026-12-21T10:00:00.000Z",
    });

    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, pulled: 1 });
    expect(store.events.get(event.id)).toMatchObject({
      title: "New from Google",
      notes: "Updated notes",
      startsAt: "2027-01-11T18:00:00.000Z",
      endsAt: "2027-01-11T19:00:00.000Z",
    });
    expect(port.writes).toHaveLength(0);
    expect(linkFor(store, USER)[0]!.googleUpdatedAt).toBe("2026-12-21T10:00:00.000Z");
    expect(linkFor(store, USER)[0]!.syncedHash).toBe(eventSyncHash(store.events.get(event.id)!));
    expect(link.id).toBeDefined();
  });

  it("suppresses echoes when Google reports our own write timestamp", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Local" });
    store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g1",
      syncedHash: eventSyncHash(event),
      googleUpdatedAt: "2026-12-21T10:00:00.000Z",
    });
    port.addEvent({
      id: "g1",
      summary: "Echoed change",
      start: { dateTime: "2027-01-10T18:00:00Z" },
      end: { dateTime: "2027-01-10T19:00:00Z" },
      updated: "2026-12-21T10:00:00.000Z",
    });
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, pulled: 0 });
    expect(store.events.get(event.id)!.title).toBe("Local");
    expect(port.writes).toHaveLength(0);
  });

  it("resolves conflicts last-write-wins in both directions", async () => {
    // Google newer than a changed local copy: Google wins.
    {
      const { store, port, deps } = await setup();
      const event = store.seedEvent({
        createdBy: USER,
        title: "Local edited",
        lastEditedAt: "2026-12-20T10:00:00.000Z",
      });
      store.seedLink({
        userId: USER,
        eventId: event.id,
        googleEventId: "g1",
        syncedHash: eventSyncHash({ ...event, title: "Previously synced" }),
        googleUpdatedAt: "2026-12-20T10:00:00.000Z",
      });
      store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
      port.addEvent({
        id: "g1",
        summary: "Google newer",
        start: { dateTime: "2027-01-10T18:00:00Z" },
        end: { dateTime: "2027-01-10T19:00:00Z" },
        updated: "2026-12-22T12:00:00.000Z",
      });
      const outcome = await syncNowForUser(deps, USER);
      expect(outcome).toMatchObject({ pushed: 0, pulled: 1 });
      expect(store.events.get(event.id)!.title).toBe("Google newer");
      expect(port.writes).toHaveLength(0);
    }
    // Local newer than the Google edit: Dates wins and patches Google.
    {
      const { store, port, deps } = await setup();
      const event = store.seedEvent({
        createdBy: USER,
        title: "Local newer",
        lastEditedAt: "2026-12-22T12:00:00.000Z",
      });
      store.seedLink({
        userId: USER,
        eventId: event.id,
        googleEventId: "g1",
        syncedHash: eventSyncHash({ ...event, title: "Previously synced" }),
        googleUpdatedAt: "2026-12-20T10:00:00.000Z",
      });
      store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
      port.addEvent({
        id: "g1",
        summary: "Google older edit",
        start: { dateTime: "2027-01-10T18:00:00Z" },
        end: { dateTime: "2027-01-10T19:00:00Z" },
        updated: "2026-12-22T09:00:00.000Z",
      });
      const outcome = await syncNowForUser(deps, USER);
      expect(outcome).toMatchObject({ pushed: 1, pulled: 0 });
      expect(store.events.get(event.id)!.title).toBe("Local newer");
      expect(port.writes[0]).toMatchObject({ op: "patch", input: { summary: "Local newer" } });
    }
  });

  it("propagates a Google deletion by archiving the local event and tombstoning the link", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Deleted in Google" });
    store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g1",
      syncedHash: eventSyncHash(event),
      googleUpdatedAt: "2026-12-20T10:00:00.000Z",
    });
    port.listResponses.push({
      items: [{ id: "g1", status: "cancelled", updated: "2026-12-21T10:00:00.000Z" }],
      nextSyncToken: "sync-2",
      truncated: false,
    });
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "synced", pushed: 0, pulled: 1 });
    expect(store.events.get(event.id)!.archivedAt).toBe(NOW.toISOString());
    expect(linkFor(store, USER)[0]!.deletedAt).toBe(NOW.toISOString());
    expect(port.writes).toHaveLength(0);
  });

  it("keeps source projections authoritative over Google edits and deletions", async () => {
    {
      const { store, port, deps } = await setup();
      const event = store.seedEvent({
        createdBy: USER,
        kind: "source",
        title: "Source title",
        lastEditedAt: "2026-12-20T10:00:00.000Z",
      });
      store.seedLink({
        userId: USER,
        eventId: event.id,
        googleEventId: "g1",
        syncedHash: eventSyncHash(event),
        googleUpdatedAt: "2026-12-20T10:00:00.000Z",
      });
      store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
      port.addEvent({
        id: "g1",
        summary: "Google tried to edit",
        start: { dateTime: "2027-01-10T18:00:00Z" },
        end: { dateTime: "2027-01-10T19:00:00Z" },
        updated: "2026-12-21T10:00:00.000Z",
      });
      const outcome = await syncNowForUser(deps, USER);
      expect(outcome).toMatchObject({ pushed: 1, pulled: 0 });
      expect(store.events.get(event.id)!.title).toBe("Source title");
      expect(port.writes[0]).toMatchObject({ op: "patch", input: { summary: "Source title" } });
    }
    {
      const { store, port, deps } = await setup();
      const event = store.seedEvent({
        createdBy: USER,
        kind: "source",
        title: "Source title",
      });
      store.seedLink({
        userId: USER,
        eventId: event.id,
        googleEventId: "g1",
        syncedHash: eventSyncHash(event),
        googleUpdatedAt: "2026-12-20T10:00:00.000Z",
      });
      store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
      port.listResponses.push({
        items: [{ id: "g1", status: "cancelled", updated: "2026-12-21T10:00:00.000Z" }],
        nextSyncToken: "sync-2",
        truncated: false,
      });
      const outcome = await syncNowForUser(deps, USER);
      expect(outcome).toMatchObject({ status: "synced", pushed: 1 });
      expect(store.events.get(event.id)!.archivedAt).toBeNull();
      expect(port.writes.some((write) => write.op === "insert")).toBe(true);
      expect(linkFor(store, USER)[0]!.deletedAt).toBeNull();
    }
  });
});

describe("Google sync: execution, tokens and errors", () => {
  it("marks the connection needs_reauth when the refresh token is rejected and never throws the tick", async () => {
    const { store, port, deps } = await setup();
    port.refreshError = new GoogleApiError(400, "invalid_grant");
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "needs_reauth", lastError: "reauth_required" });
    const connection = await store.loadConnectionByUser(USER);
    expect(connection!.status).toBe("needs_reauth");
    expect(connection!.lastError).toBe("reauth_required");
    expect(connection!.claimedAt).toBeNull();
    const due = await runDueGoogleSyncs(deps);
    expect(due).toEqual({ connections: 0, synced: 0, needs_reauth: 0, errors: 0 });
  });

  it("falls back to a full resync when Google answers 410 for an expired sync token", async () => {
    const { store, port, deps } = await setup();
    const connection = await store.loadConnectionByUser(USER);
    await store.updateCredentials(connection!.id, { syncToken: "old-token", updatedAt: NOW.toISOString() });
    port.listResponses.push(new GoogleApiError(410, "fullSyncRequired"), {
      items: [],
      nextSyncToken: "fresh-token",
      truncated: false,
    });
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome.status).toBe("synced");
    expect(port.listCalls.map((call) => call.syncToken)).toEqual(["old-token", null]);
    expect((await store.loadConnectionByUser(USER))!.syncToken).toBe("fresh-token");
  });

  it("drops the sync token when pagination was truncated so the next tick scans again", async () => {
    const { store, port, deps } = await setup();
    const connection = await store.loadConnectionByUser(USER);
    await store.updateCredentials(connection!.id, { syncToken: "old-token", updatedAt: NOW.toISOString() });
    port.listResponses.push({ items: [], nextSyncToken: null, truncated: true });
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome.status).toBe("synced");
    expect((await store.loadConnectionByUser(USER))!.syncToken).toBeNull();
  });

  it("returns busy while another tick holds the claim and runDue claims each connection once", async () => {
    const { store, port, deps } = await setup();
    const connection = await store.loadConnectionByUser(USER);
    await store.updateCredentials(connection!.id, {
      claimedAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(await syncNowForUser(deps, USER)).toMatchObject({ status: "busy" });
    expect(port.listCalls).toHaveLength(0);

    await store.releaseClaim(connection!.id, NOW.toISOString());
    const due = await runDueGoogleSyncs(deps, { limit: 5 });
    expect(due).toEqual({ connections: 1, synced: 1, needs_reauth: 0, errors: 0 });
    expect(port.listCalls).toHaveLength(1);
  });

  it("records a Google API error on the connection instead of crashing", async () => {
    const { store, port, deps } = await setup();
    port.listResponses.push(new GoogleApiError(500, "backendError"));
    const outcome = await syncNowForUser(deps, USER);
    expect(outcome).toMatchObject({ status: "error", lastError: "google_error_500" });
    const connection = await store.loadConnectionByUser(USER);
    expect(connection!.lastError).toBe("google_error_500");
    expect(connection!.status).toBe("connected");
    expect(connection!.claimedAt).toBeNull();
  });
});
