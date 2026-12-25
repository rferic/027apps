import { describe, expect, it } from "vitest";
import { eventSyncHash } from "./mapping";
import {
  disconnectGoogleCalendar,
  getGoogleConnectionView,
  listWritableGoogleCalendars,
  selectGoogleCalendar,
} from "./connection";
import { connectionEncryptionSlot } from "./tokens";
import { FakeGooglePort, MemoryGoogleStore, testEncryption } from "./test-helpers";
import { GoogleConnectionError } from "./types";

const USER = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-22T10:00:00.000Z");

async function setup() {
  const store = new MemoryGoogleStore();
  const port = new FakeGooglePort();
  const encryption = testEncryption();
  const refreshTokenEncrypted = (await encryption.encrypt(
    "refresh-token-x",
    connectionEncryptionSlot(USER),
  ))!;
  const connection = store.seedConnection({
    userId: USER,
    refreshTokenEncrypted,
    calendarId: "primary",
    syncToken: "sync-old",
  });
  return {
    store,
    port,
    encryption,
    connection,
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

describe("Google connection lifecycle", () => {
  it("lists only writable calendars, primary first", async () => {
    const { deps } = await setup();
    const calendars = await listWritableGoogleCalendars(deps, USER);
    expect(calendars.map((entry) => entry.id)).toEqual([
      "ana@example.com",
      "family@group.calendar.google.com",
    ]);
    expect(calendars[0]!.primary).toBe(true);
  });

  it("refuses to list without a connection and when reauth is needed", async () => {
    const { deps } = await setup();
    await expect(listWritableGoogleCalendars(deps, "other")).rejects.toMatchObject({
      code: "not_connected",
    });
    const { store, connection } = await setup();
    await store.updateConnectionMeta(connection.id, {
      status: "needs_reauth",
      lastError: "reauth_required",
      updatedAt: NOW.toISOString(),
    });
    await expect(listWritableGoogleCalendars({ ...deps, store }, USER)).rejects.toMatchObject({
      code: "needs_reauth",
    });
  });

  it("changes calendar with a clean import: clears imported links/selections, archives imported events and resets the token but keeps explicit selections", async () => {
    const { store, deps } = await setup();
    const imported = store.seedEvent({ createdBy: USER, kind: "google", title: "Imported" });
    const local = store.seedEvent({ createdBy: USER, kind: "reminder", title: "Local" });
    store.seedLink({
      userId: USER,
      eventId: imported.id,
      googleEventId: "g-1",
      syncedHash: eventSyncHash(imported),
    });
    store.seedLink({
      userId: USER,
      eventId: local.id,
      googleEventId: "g-2",
      syncedHash: eventSyncHash(local),
    });
    store.seedSelection({
      userId: USER,
      eventId: imported.id,
      calendarId: "primary",
    });
    store.seedSelection({
      userId: USER,
      eventId: local.id,
      calendarId: "family@group.calendar.google.com",
    });

    const view = await selectGoogleCalendar(deps, USER, "family@group.calendar.google.com");
    expect(view.calendarId).toBe("family@group.calendar.google.com");
    expect(view.calendarSummary).toBe("Family");
    const links = await store.listLinks(USER);
    expect(links.map((link) => link.eventId)).toEqual([local.id]);
    expect(links[0]!.calendarId).toBe("primary");
    expect((await store.listSelections(USER)).map((selection) => selection.eventId)).toEqual([
      local.id,
    ]);
    expect(store.events.get(imported.id)!.archivedAt).toBe(NOW.toISOString());
    expect(store.events.get(local.id)!.archivedAt).toBeNull();
    expect((await store.loadConnectionByUser(USER))!.syncToken).toBeNull();
  });

  it("also keeps explicit selections when the primary alias resolves to the same calendar", async () => {
    const { store, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, kind: "google" });
    store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g-1",
      syncedHash: eventSyncHash(event),
    });
    store.seedSelection({ userId: USER, eventId: event.id, calendarId: "primary" });
    const view = await selectGoogleCalendar(deps, USER, "ana@example.com");
    expect(view.calendarId).toBe("ana@example.com");
    expect(await store.listLinks(USER)).toHaveLength(1);
    expect(await store.listSelections(USER)).toHaveLength(1);
    expect(store.events.get(event.id)!.archivedAt).toBeNull();
  });

  it("rejects calendars the user cannot write", async () => {
    const { deps } = await setup();
    await expect(
      selectGoogleCalendar(deps, USER, "reader@group.calendar.google.com"),
    ).rejects.toMatchObject({ code: "invalid_calendar" });
    await expect(selectGoogleCalendar(deps, USER, "   ")).rejects.toBeInstanceOf(
      GoogleConnectionError,
    );
  });

  it("disconnects: revokes the refresh token, deletes the connection and keeps events/links", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, kind: "google" });
    store.seedLink({
      userId: USER,
      eventId: event.id,
      googleEventId: "g-1",
      syncedHash: eventSyncHash(event),
    });
    const result = await disconnectGoogleCalendar(deps, USER);
    expect(result).toEqual({ disconnected: true });
    expect(port.revoked).toEqual(["refresh-token-x"]);
    expect(await store.loadConnectionByUser(USER)).toBeNull();
    expect(store.events.get(event.id)).toBeDefined();
    expect(await store.listLinks(USER)).toHaveLength(1);
    expect(await disconnectGoogleCalendar(deps, USER)).toEqual({ disconnected: false });
  });

  it("never returns token fields in the status view", async () => {
    const { store } = await setup();
    const view = await getGoogleConnectionView(store, USER);
    expect(view).toEqual({
      googleAccountEmail: "ana@example.com",
      calendarId: "primary",
      calendarSummary: null,
      status: "connected",
      lastSyncAt: null,
      lastError: null,
    });
    expect(JSON.stringify(view)).not.toMatch(/token|encrypted/i);
  });
});
