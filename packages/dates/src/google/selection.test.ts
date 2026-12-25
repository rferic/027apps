import { describe, expect, it } from "vitest";
import { eventSyncHash } from "./mapping";
import {
  getGoogleEventSyncState,
  selectGoogleEvent,
  unselectGoogleEvent,
  type GoogleSelectionDeps,
} from "./selection";
import { connectionEncryptionSlot } from "./tokens";
import { FakeGooglePort, MemoryGoogleStore, testEncryption } from "./test-helpers";
import { GoogleApiError } from "./types";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-22T10:00:00.000Z");

async function setup(options: { connect?: boolean } = {}) {
  const store = new MemoryGoogleStore();
  const port = new FakeGooglePort();
  const encryption = testEncryption();
  const refreshTokenEncrypted = (await encryption.encrypt(
    "refresh-token-1",
    connectionEncryptionSlot(USER),
  ))!;
  if (options.connect !== false) {
    store.seedConnection({
      userId: USER,
      refreshTokenEncrypted,
      calendarId: "primary",
    });
  }
  const deps: GoogleSelectionDeps = {
    store,
    port,
    encryption,
    clientId: "cid",
    clientSecret: "sec",
    now: () => NOW,
  };
  return { store, port, deps };
}

describe("selectGoogleEvent", () => {
  it("selects the default writable calendar, creates the Google copy and marks the state synced", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({
      createdBy: OTHER,
      title: "Shared dinner",
      startsAt: "2027-01-10T20:00:00.000Z",
      participantIds: [USER],
    });

    const state = await selectGoogleEvent(deps, USER, event.id);
    expect(state).toMatchObject({
      selected: true,
      calendarId: "ana@example.com",
      calendarSummary: "Ana",
      status: "synced",
      googleEventId: "google-1",
      lastError: null,
    });
    expect(port.writes).toHaveLength(1);
    expect(port.writes[0]).toMatchObject({
      op: "insert",
      calendarId: "ana@example.com",
      input: { summary: "Shared dinner" },
    });
    const selection = await store.loadSelection(USER, event.id);
    expect(selection).toMatchObject({
      calendarId: "ana@example.com",
      calendarSummary: "Ana",
      state: "selected",
    });
    const link = await store.loadLink(USER, event.id);
    expect(link).toMatchObject({
      calendarId: "ana@example.com",
      googleEventId: "google-1",
      deletedAt: null,
    });
    expect(link!.syncedHash).toBe(eventSyncHash(event));
  });

  it("is idempotent when the event is already selected on the same calendar", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Once" });
    await selectGoogleEvent(deps, USER, event.id);
    expect(port.writes).toHaveLength(1);

    const again = await selectGoogleEvent(deps, USER, event.id);
    expect(again).toMatchObject({ selected: true, status: "synced" });
    expect(port.writes).toHaveLength(1);
    expect(await store.listLinks(USER)).toHaveLength(1);
  });

  it("accepts an explicit writable calendar and changes calendar by deleting before inserting", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Family" });
    await selectGoogleEvent(deps, USER, event.id, "primary");
    const oldLink = (await store.loadLink(USER, event.id))!;

    const moved = await selectGoogleEvent(
      deps,
      USER,
      event.id,
      "family@group.calendar.google.com",
    );
    expect(moved).toMatchObject({
      selected: true,
      calendarId: "family@group.calendar.google.com",
      calendarSummary: "Family",
      status: "synced",
    });
    expect(port.writes.map((write) => write.op)).toEqual(["insert", "delete", "insert"]);
    expect(port.writes[1]).toMatchObject({
      op: "delete",
      calendarId: "ana@example.com",
      eventId: oldLink.googleEventId,
    });
    expect(port.writes[2]).toMatchObject({
      op: "insert",
      calendarId: "family@group.calendar.google.com",
    });
    const link = (await store.loadLink(USER, event.id))!;
    expect(link.calendarId).toBe("family@group.calendar.google.com");
    expect(link.googleEventId).not.toBe(oldLink.googleEventId);
    expect(await store.listLinks(USER)).toHaveLength(1);
  });

  it("does not insert the new copy when deleting the old one fails, and records the error", async () => {
    const { store, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER, title: "Stay" });
    await selectGoogleEvent(deps, USER, event.id, "primary");
    const depsPort = deps.port as FakeGooglePort;
    const originalDelete = depsPort.deleteEvent.bind(depsPort);
    depsPort.deleteEvent = async (access, calendarId, eventId) => {
      if (calendarId === "ana@example.com") {
        throw new GoogleApiError(500, "backendError");
      }
      return originalDelete(access, calendarId, eventId);
    };
    await expect(
      selectGoogleEvent(deps, USER, event.id, "family@group.calendar.google.com"),
    ).rejects.toMatchObject({ code: "failed" });
    const link = (await store.loadLink(USER, event.id))!;
    expect(link.calendarId).toBe("ana@example.com");
    const selection = (await store.loadSelection(USER, event.id))!;
    expect(selection.calendarId).toBe("family@group.calendar.google.com");
    expect(selection.state).toBe("error");
    expect(selection.lastError).toBe("google_error_500");
  });

  it("refuses without a connection, with needs_reauth, an invalid calendar or a hidden event", async () => {
    {
      const { store, deps } = await setup({ connect: false });
      const event = store.seedEvent({ createdBy: USER });
      await expect(selectGoogleEvent(deps, USER, event.id)).rejects.toMatchObject({
        code: "not_connected",
      });
    }
    {
      const { store, deps } = await setup();
      const connection = (await store.loadConnectionByUser(USER))!;
      await store.updateConnectionMeta(connection.id, {
        status: "needs_reauth",
        updatedAt: NOW.toISOString(),
      });
      const event = store.seedEvent({ createdBy: USER });
      await expect(selectGoogleEvent(deps, USER, event.id)).rejects.toMatchObject({
        code: "needs_reauth",
      });
    }
    {
      const { store, deps } = await setup();
      const event = store.seedEvent({ createdBy: USER });
      await expect(
        selectGoogleEvent(deps, USER, event.id, "reader@group.calendar.google.com"),
      ).rejects.toMatchObject({ code: "invalid_calendar" });
      await expect(selectGoogleEvent(deps, USER, event.id, "   ")).rejects.toMatchObject({
        code: "invalid_calendar",
      });
    }
    {
      const { store, deps } = await setup();
      const hidden = store.seedEvent({ createdBy: OTHER });
      await expect(selectGoogleEvent(deps, USER, hidden.id)).rejects.toMatchObject({
        code: "not_found",
      });
      const archived = store.seedEvent({ createdBy: USER, archivedAt: NOW.toISOString() });
      await expect(selectGoogleEvent(deps, USER, archived.id)).rejects.toMatchObject({
        code: "not_found",
      });
    }
  });

  it("marks the connection needs_reauth when Google rejects the token during selection", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER });
    port.refreshError = new GoogleApiError(400, "invalid_grant");
    await expect(selectGoogleEvent(deps, USER, event.id)).rejects.toMatchObject({
      code: "needs_reauth",
    });
    expect((await store.loadConnectionByUser(USER))!.status).toBe("needs_reauth");
  });
});

describe("unselectGoogleEvent", () => {
  it("deletes only the caller's Google copy, tombstones the link and keeps the local event", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: OTHER, title: "Shared", participantIds: [USER] });
    await selectGoogleEvent(deps, USER, event.id);
    port.writes.length = 0;

    const state = await unselectGoogleEvent(deps, USER, event.id);
    expect(state).toEqual({
      selected: false,
      calendarId: null,
      calendarSummary: null,
      googleEventId: null,
      status: "not_selected",
      lastError: null,
      lastSyncedAt: null,
    });
    expect(port.writes).toEqual([
      { op: "delete", calendarId: "ana@example.com", eventId: "google-1" },
    ]);
    expect(await store.loadSelection(USER, event.id)).toBeNull();
    const link = (await store.loadLink(USER, event.id))!;
    expect(link.deletedAt).toBe(NOW.toISOString());
    expect(store.events.get(event.id)!.archivedAt).toBeNull();

    // Unselecting again is a no-op.
    const again = await unselectGoogleEvent(deps, USER, event.id);
    expect(again.selected).toBe(false);
    expect(port.writes).toHaveLength(1);
  });

  it("still removes the local selection and tombstones the link when reauth is needed", async () => {
    const { store, port, deps } = await setup();
    const event = store.seedEvent({ createdBy: USER });
    await selectGoogleEvent(deps, USER, event.id);
    const connection = (await store.loadConnectionByUser(USER))!;
    await store.updateConnectionMeta(connection.id, {
      status: "needs_reauth",
      updatedAt: NOW.toISOString(),
    });
    port.writes.length = 0;

    const state = await unselectGoogleEvent(deps, USER, event.id);
    expect(state.selected).toBe(false);
    expect(port.writes).toHaveLength(0);
    expect(await store.loadSelection(USER, event.id)).toBeNull();
    expect((await store.loadLink(USER, event.id))!.deletedAt).toBe(NOW.toISOString());
  });

  it("refuses an event the caller cannot see", async () => {
    const { store, deps } = await setup();
    const hidden = store.seedEvent({ createdBy: OTHER });
    await expect(unselectGoogleEvent(deps, USER, hidden.id)).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("getGoogleEventSyncState", () => {
  it("derives not_selected, pending, needs_reauth, error and synced from the stored rows", async () => {
    const { store } = await setup();
    const event = store.seedEvent({ createdBy: USER });
    expect(await getGoogleEventSyncState(store, USER, event.id)).toMatchObject({
      selected: false,
      status: "not_selected",
    });

    store.seedSelection({
      userId: USER,
      eventId: event.id,
      calendarId: "primary",
      calendarSummary: "Primary",
    });
    expect(await getGoogleEventSyncState(store, USER, event.id)).toMatchObject({
      selected: true,
      calendarId: "primary",
      calendarSummary: "Primary",
      googleEventId: null,
      status: "pending",
    });

    store.seedLink({
      userId: USER,
      eventId: event.id,
      calendarId: "primary",
      googleEventId: "g1",
      syncedHash: "hash",
    });
    expect(await getGoogleEventSyncState(store, USER, event.id)).toMatchObject({
      status: "synced",
      googleEventId: "g1",
    });

    const selection = (await store.loadSelection(USER, event.id))!;
    await store.updateSelection(selection.id, {
      state: "error",
      lastError: "google_error_500",
      updatedAt: NOW.toISOString(),
    });
    expect(await getGoogleEventSyncState(store, USER, event.id)).toMatchObject({
      status: "error",
      lastError: "google_error_500",
    });

    const connection = (await store.loadConnectionByUser(USER))!;
    await store.updateConnectionMeta(connection.id, {
      status: "needs_reauth",
      updatedAt: NOW.toISOString(),
    });
    expect(await getGoogleEventSyncState(store, USER, event.id)).toMatchObject({
      status: "needs_reauth",
    });
  });
});
