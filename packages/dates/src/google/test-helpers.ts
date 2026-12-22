/**
 * In-memory GoogleSyncStore + fake GoogleCalendarPort for the sync tests.
 * Never touches Postgres or the network.
 */

import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import { createSettingsEncryption } from "@027apps/core/crypto.js";
import type { ArmRemindersPlan, ReminderRow } from "../domain/reminders";
import type {
  GoogleCalendarListEntry,
  GoogleCalendarPort,
  GoogleConnectionRecord,
  GoogleEvent,
  GoogleEventWrite,
  GoogleEventsSyncResult,
  GoogleLinkRecord,
  GoogleSelectionRecord,
  GoogleSyncSettings,
  GoogleSyncStore,
  GoogleTokenResponse,
  InsertGoogleLink,
  InsertSyncedEvent,
  SaveGoogleConnectionInput,
  SelectedEventRecord,
  SyncedEventRecord,
  UpdateSyncedEvent,
  UpsertGoogleSelectionInput,
} from "./types";
import { GoogleApiError } from "./types";

export function testEncryption(): EncryptionKeyPort {
  return createSettingsEncryption(Buffer.alloc(32, 7).toString("base64"));
}

interface StateRow {
  state: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
}

interface ConnectionRow {
  connection: GoogleConnectionRecord;
  claimedAt: string | null;
}

export class MemoryGoogleStore implements GoogleSyncStore {
  states: StateRow[] = [];
  connections = new Map<string, ConnectionRow>();
  links: GoogleLinkRecord[] = [];
  selections: GoogleSelectionRecord[] = [];
  events = new Map<string, SyncedEventRecord>();
  participants = new Map<string, string[]>();
  reminders = new Map<string, ReminderRow[]>();
  settings: GoogleSyncSettings = { tz: "Europe/Madrid", maxReminders: 5 };
  private counter = 0;

  private nextId(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.counter}`;
  }

  seedConnection(input: {
    userId: string;
    refreshTokenEncrypted?: string;
    accessTokenEncrypted?: string | null;
    accessTokenExpiresAt?: string | null;
    calendarId?: string;
    calendarSummary?: string | null;
    status?: "connected" | "needs_reauth";
    syncToken?: string | null;
    googleAccountEmail?: string | null;
    claimedAt?: string | null;
    lastSyncAt?: string | null;
  }): GoogleConnectionRecord {
    const id = this.nextId("conn");
    const now = "2026-12-22T10:00:00.000Z";
    const connection: GoogleConnectionRecord = {
      id,
      userId: input.userId,
      googleAccountEmail: input.googleAccountEmail ?? "ana@example.com",
      calendarId: input.calendarId ?? "primary",
      calendarSummary: input.calendarSummary ?? null,
      status: input.status ?? "connected",
      lastSyncAt: input.lastSyncAt ?? null,
      lastError: null,
      refreshTokenEncrypted: input.refreshTokenEncrypted ?? "v1:iv:tag:cipher",
      accessTokenEncrypted: input.accessTokenEncrypted ?? null,
      accessTokenExpiresAt: input.accessTokenExpiresAt ?? null,
      syncToken: input.syncToken ?? null,
      claimedAt: input.claimedAt ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.connections.set(input.userId, { connection, claimedAt: input.claimedAt ?? null });
    return connection;
  }

  seedEvent(
    event: Partial<SyncedEventRecord> & {
      id?: string;
      createdBy: string;
      participantIds?: readonly string[];
    },
  ): SyncedEventRecord {
    const id = event.id ?? this.nextId("evt");
    const { participantIds, ...rest } = event;
    if (participantIds) this.participants.set(id, [...participantIds]);
    const record: SyncedEventRecord = {
      id,
      title: "Event",
      kind: "reminder",
      recurrence: "none",
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2027-01-10T09:00:00.000Z",
      endsAt: null,
      tz: "Europe/Madrid",
      notes: null,
      reminderSpec: [],
      lastEditedAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-20T10:00:00.000Z",
      archivedAt: null,
      dismissedAt: null,
      ...rest,
    };
    this.events.set(id, record);
    return record;
  }

  seedSelection(input: Partial<GoogleSelectionRecord> & { userId: string; eventId: string }): GoogleSelectionRecord {
    const now = "2026-12-20T10:00:00.000Z";
    const record: GoogleSelectionRecord = {
      id: this.nextId("sel"),
      calendarId: "primary",
      calendarSummary: null,
      state: "selected",
      lastError: null,
      createdAt: now,
      updatedAt: now,
      ...input,
    };
    const existing = this.selections.findIndex(
      (row) => row.userId === record.userId && row.eventId === record.eventId,
    );
    if (existing >= 0) this.selections.splice(existing, 1, record);
    else this.selections.push(record);
    return { ...record };
  }

  seedLink(link: Partial<GoogleLinkRecord> & {
    userId: string;
    eventId: string;
    googleEventId: string;
    syncedHash: string;
  }): GoogleLinkRecord {
    const now = "2026-12-20T10:00:00.000Z";
    const record: GoogleLinkRecord = {
      id: this.nextId("link"),
      calendarId: "primary",
      googleEtag: null,
      googleUpdatedAt: "2026-12-20T10:00:00.000Z",
      lastSyncedAt: now,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      ...link,
    };
    this.links.push(record);
    return record;
  }

  private connectionByUser(userId: string): GoogleConnectionRecord | null {
    const row = this.connections.get(userId);
    if (!row) return null;
    const links = this.links;
    return {
      ...row.connection,
      claimedAt: row.claimedAt,
      calendarSummary:
        row.connection.calendarSummary ??
        (links.length >= 0 ? row.connection.calendarSummary : null),
    };
  }

  async pruneOAuthStates(now: string): Promise<void> {
    this.states = this.states.filter((row) => row.expiresAt > now);
  }
  async insertOAuthState(row: StateRow): Promise<void> {
    this.states.push({ ...row });
  }
  async consumeOAuthState(state: string, now: string): Promise<{ userId: string } | null> {
    const index = this.states.findIndex((row) => row.state === state);
    if (index < 0) return null;
    const [row] = this.states.splice(index, 1);
    if (!row || row.expiresAt <= now) return null;
    return { userId: row.userId };
  }
  async loadConnectionByUser(userId: string): Promise<GoogleConnectionRecord | null> {
    return this.connectionByUser(userId);
  }
  async saveConnection(input: SaveGoogleConnectionInput): Promise<GoogleConnectionRecord> {
    const existing = this.connections.get(input.userId);
    const now = input.now;
    if (existing) {
      existing.connection = {
        ...existing.connection,
        googleAccountEmail: input.googleAccountEmail,
        refreshTokenEncrypted: input.refreshTokenEncrypted,
        accessTokenEncrypted: input.accessTokenEncrypted,
        accessTokenExpiresAt: input.accessTokenExpiresAt,
        syncToken: null,
        status: "connected",
        lastError: null,
        updatedAt: now,
      };
      existing.claimedAt = null;
      return this.connectionByUser(input.userId)!;
    }
    const connection: GoogleConnectionRecord = {
      id: input.connectionId,
      userId: input.userId,
      googleAccountEmail: input.googleAccountEmail,
      calendarId: input.calendarId,
      calendarSummary: input.calendarSummary,
      status: "connected",
      lastSyncAt: null,
      lastError: null,
      refreshTokenEncrypted: input.refreshTokenEncrypted,
      accessTokenEncrypted: input.accessTokenEncrypted,
      accessTokenExpiresAt: input.accessTokenExpiresAt,
      syncToken: null,
      claimedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.connections.set(input.userId, { connection, claimedAt: null });
    return this.connectionByUser(input.userId)!;
  }
  async updateConnectionMeta(connectionId: string, patch: {
    googleAccountEmail?: string | null;
    calendarId?: string;
    calendarSummary?: string | null;
    status?: "connected" | "needs_reauth";
    lastSyncAt?: string | null;
    lastError?: string | null;
    updatedAt: string;
  }): Promise<void> {
    for (const row of this.connections.values()) {
      if (row.connection.id !== connectionId) continue;
      const next = { ...row.connection };
      if (patch.googleAccountEmail !== undefined) next.googleAccountEmail = patch.googleAccountEmail;
      if (patch.calendarId !== undefined) next.calendarId = patch.calendarId;
      if (patch.calendarSummary !== undefined) next.calendarSummary = patch.calendarSummary;
      if (patch.status !== undefined) next.status = patch.status;
      if (patch.lastSyncAt !== undefined) next.lastSyncAt = patch.lastSyncAt;
      if (patch.lastError !== undefined) next.lastError = patch.lastError;
      next.updatedAt = patch.updatedAt;
      row.connection = next;
    }
  }
  async updateCredentials(connectionId: string, patch: {
    refreshTokenEncrypted?: string;
    accessTokenEncrypted?: string | null;
    accessTokenExpiresAt?: string | null;
    syncToken?: string | null;
    claimedAt?: string | null;
    updatedAt: string;
  }): Promise<void> {
    for (const row of this.connections.values()) {
      if (row.connection.id !== connectionId) continue;
      const next = { ...row.connection };
      if (patch.refreshTokenEncrypted !== undefined) next.refreshTokenEncrypted = patch.refreshTokenEncrypted;
      if (patch.accessTokenEncrypted !== undefined) next.accessTokenEncrypted = patch.accessTokenEncrypted;
      if (patch.accessTokenExpiresAt !== undefined) next.accessTokenExpiresAt = patch.accessTokenExpiresAt;
      if (patch.syncToken !== undefined) next.syncToken = patch.syncToken;
      if (patch.claimedAt !== undefined) {
        row.claimedAt = patch.claimedAt;
        next.claimedAt = patch.claimedAt;
      }
      next.updatedAt = patch.updatedAt;
      row.connection = next;
    }
  }
  async deleteConnection(userId: string): Promise<void> {
    this.connections.delete(userId);
  }
  async claimConnectionForUser(userId: string, now: string, staleBefore: string): Promise<GoogleConnectionRecord | null> {
    const row = this.connections.get(userId);
    if (!row) return null;
    if (row.claimedAt !== null && row.claimedAt >= staleBefore) return null;
    row.claimedAt = now;
    row.connection.claimedAt = now;
    return this.connectionByUser(userId);
  }
  async claimDueConnection(
    now: string,
    staleBefore: string,
    excludeIds: readonly string[] = [],
  ): Promise<GoogleConnectionRecord | null> {
    const candidates = [...this.connections.values()]
      .filter((row) => !excludeIds.includes(row.connection.id))
      .filter((row) => row.connection.status === "connected")
      .filter((row) => row.claimedAt === null || row.claimedAt < staleBefore)
      .sort((a, b) => {
        const left = a.connection.lastSyncAt ?? "";
        const right = b.connection.lastSyncAt ?? "";
        if (left !== right) return left < right ? -1 : 1;
        return a.connection.id < b.connection.id ? -1 : 1;
      });
    const row = candidates[0];
    if (!row) return null;
    row.claimedAt = now;
    row.connection.claimedAt = now;
    return this.connectionByUser(row.connection.userId);
  }
  async releaseClaim(connectionId: string, now: string): Promise<void> {
    for (const row of this.connections.values()) {
      if (row.connection.id !== connectionId) continue;
      row.claimedAt = null;
      row.connection.claimedAt = null;
      row.connection.updatedAt = now;
    }
  }
  async listLinks(userId: string): Promise<GoogleLinkRecord[]> {
    return this.links.filter((link) => link.userId === userId).map((link) => ({ ...link }));
  }
  async loadLink(userId: string, eventId: string): Promise<GoogleLinkRecord | null> {
    const link = this.links.find((row) => row.userId === userId && row.eventId === eventId);
    return link ? { ...link } : null;
  }
  async deleteLink(linkId: string): Promise<void> {
    this.links = this.links.filter((row) => row.id !== linkId);
  }
  async listSelections(userId: string): Promise<GoogleSelectionRecord[]> {
    return this.selections
      .filter((row) => row.userId === userId)
      .map((row) => ({ ...row }))
      .sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt)));
  }
  async loadSelection(userId: string, eventId: string): Promise<GoogleSelectionRecord | null> {
    const row = this.selections.find((item) => item.userId === userId && item.eventId === eventId);
    return row ? { ...row } : null;
  }
  async upsertSelection(input: UpsertGoogleSelectionInput): Promise<GoogleSelectionRecord> {
    const existing = this.selections.find(
      (row) => row.userId === input.userId && row.eventId === input.eventId,
    );
    if (existing) {
      existing.calendarId = input.calendarId;
      existing.calendarSummary = input.calendarSummary;
      existing.state = input.state ?? "selected";
      existing.lastError = input.lastError ?? null;
      existing.updatedAt = input.now;
      return { ...existing };
    }
    const record: GoogleSelectionRecord = {
      id: this.nextId("sel"),
      userId: input.userId,
      eventId: input.eventId,
      calendarId: input.calendarId,
      calendarSummary: input.calendarSummary,
      state: input.state ?? "selected",
      lastError: input.lastError ?? null,
      createdAt: input.now,
      updatedAt: input.now,
    };
    this.selections.push(record);
    return { ...record };
  }
  async updateSelection(
    selectionId: string,
    patch: {
      calendarId?: string;
      calendarSummary?: string | null;
      state?: "selected" | "error";
      lastError?: string | null;
      updatedAt: string;
    },
  ): Promise<void> {
    const row = this.selections.find((item) => item.id === selectionId);
    if (!row) return;
    if (patch.calendarId !== undefined) row.calendarId = patch.calendarId;
    if (patch.calendarSummary !== undefined) row.calendarSummary = patch.calendarSummary;
    if (patch.state !== undefined) row.state = patch.state;
    if (patch.lastError !== undefined) row.lastError = patch.lastError;
    row.updatedAt = patch.updatedAt;
  }
  async deleteSelection(userId: string, eventId: string): Promise<void> {
    this.selections = this.selections.filter(
      (row) => !(row.userId === userId && row.eventId === eventId),
    );
  }
  private canAccess(event: SyncedEventRecord, userId: string): boolean {
    if (event.archivedAt !== null || event.dismissedAt !== null) return false;
    if (event.createdBy === userId) return true;
    return (this.participants.get(event.id) ?? []).includes(userId);
  }
  async listSelectedEvents(userId: string): Promise<SelectedEventRecord[]> {
    const selections = await this.listSelections(userId);
    return selections.map((selection) => {
      const event = this.events.get(selection.eventId) ?? null;
      return {
        selection,
        event: event ? { ...event } : null,
        canAccess: event ? this.canAccess(event, userId) : false,
      };
    });
  }
  async getVisibleEvent(userId: string, eventId: string): Promise<SyncedEventRecord | null> {
    const event = this.events.get(eventId);
    if (!event || !this.canAccess(event, userId)) return null;
    return { ...event };
  }
  async insertLink(link: InsertGoogleLink): Promise<GoogleLinkRecord> {
    if (this.links.some((row) => row.userId === link.userId && row.eventId === link.eventId)) {
      throw new Error("duplicate event link");
    }
    if (
      this.links.some(
        (row) =>
          row.userId === link.userId &&
          row.calendarId === link.calendarId &&
          row.googleEventId === link.googleEventId,
      )
    ) {
      throw new Error("duplicate google link");
    }
    const record: GoogleLinkRecord = {
      id: this.nextId("link"),
      userId: link.userId,
      eventId: link.eventId,
      calendarId: link.calendarId,
      googleEventId: link.googleEventId,
      googleEtag: link.googleEtag,
      googleUpdatedAt: link.googleUpdatedAt,
      syncedHash: link.syncedHash,
      lastSyncedAt: link.lastSyncedAt,
      deletedAt: null,
      createdAt: link.lastSyncedAt,
      updatedAt: link.lastSyncedAt,
    };
    this.links.push(record);
    return { ...record };
  }
  async updateLink(linkId: string, patch: {
    calendarId?: string;
    googleEventId?: string;
    googleEtag?: string | null;
    googleUpdatedAt?: string | null;
    syncedHash?: string;
    lastSyncedAt?: string;
    deletedAt?: string | null;
    updatedAt: string;
  }): Promise<void> {
    const link = this.links.find((row) => row.id === linkId);
    if (!link) throw new Error(`link ${linkId} not found`);
    if (patch.calendarId !== undefined) link.calendarId = patch.calendarId;
    if (patch.googleEventId !== undefined) link.googleEventId = patch.googleEventId;
    if (patch.googleEtag !== undefined) link.googleEtag = patch.googleEtag;
    if (patch.googleUpdatedAt !== undefined) link.googleUpdatedAt = patch.googleUpdatedAt;
    if (patch.syncedHash !== undefined) link.syncedHash = patch.syncedHash;
    if (patch.lastSyncedAt !== undefined) link.lastSyncedAt = patch.lastSyncedAt;
    if (patch.deletedAt !== undefined) link.deletedAt = patch.deletedAt;
    link.updatedAt = patch.updatedAt;
  }
  async deleteLinksForUser(userId: string): Promise<void> {
    this.links = this.links.filter((link) => link.userId !== userId);
  }
  async deleteLinksOutsideCalendar(userId: string, calendarId: string): Promise<void> {
    this.links = this.links.filter((link) => link.userId !== userId || link.calendarId === calendarId);
  }
  async readSettings(): Promise<GoogleSyncSettings> {
    return { ...this.settings };
  }
  async listOwnedEvents(userId: string): Promise<SyncedEventRecord[]> {
    return [...this.events.values()]
      .filter((event) => event.createdBy === userId)
      .sort((a, b) => {
        if (a.startsAt !== b.startsAt) return a.startsAt < b.startsAt ? -1 : 1;
        return a.id < b.id ? -1 : 1;
      });
  }
  async getEvent(eventId: string): Promise<SyncedEventRecord | null> {
    const event = this.events.get(eventId);
    return event ? { ...event } : null;
  }
  async insertEvent(input: InsertSyncedEvent): Promise<SyncedEventRecord> {
    const id = this.nextId("evt");
    const record: SyncedEventRecord = {
      id,
      title: input.title,
      kind: input.kind,
      recurrence: input.recurrence,
      allDay: input.allDay,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      tz: input.tz,
      notes: input.notes,
      reminderSpec: input.reminderSpec,
      createdBy: input.createdBy,
      lastEditedAt: input.lastEditedAt,
      updatedAt: input.updatedAt,
      archivedAt: null,
      dismissedAt: null,
    };
    this.events.set(id, record);
    return { ...record };
  }
  async updateEvent(eventId: string, input: UpdateSyncedEvent): Promise<SyncedEventRecord> {
    const existing = this.events.get(eventId);
    if (!existing) throw new Error("event not found");
    const next: SyncedEventRecord = {
      ...existing,
      title: input.title,
      recurrence: input.recurrence,
      allDay: input.allDay,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      tz: input.tz,
      notes: input.notes,
      reminderSpec: input.reminderSpec,
      lastEditedAt: input.lastEditedAt,
      updatedAt: input.updatedAt,
    };
    this.events.set(eventId, next);
    return { ...next };
  }
  async archiveEvent(eventId: string, now: string): Promise<void> {
    const event = this.events.get(eventId);
    if (!event) return;
    if (event.archivedAt === null) event.archivedAt = now;
    event.lastEditedAt = now;
    event.updatedAt = now;
    const rows = this.reminders.get(eventId) ?? [];
    for (const row of rows) {
      if (row.state === "scheduled") row.state = "cancelled";
    }
  }
  async archiveImportedGoogleEvents(userId: string, now: string): Promise<void> {
    for (const event of this.events.values()) {
      if (event.createdBy === userId && event.kind === "google" && event.archivedAt === null) {
        event.archivedAt = now;
        event.updatedAt = now;
      }
    }
  }
  async loadReminderRows(eventId: string): Promise<ReminderRow[]> {
    return (this.reminders.get(eventId) ?? []).map((row) => ({ ...row }));
  }
  async applyReminderPlan(eventId: string, plan: ArmRemindersPlan): Promise<void> {
    const rows = this.reminders.get(eventId) ?? [];
    for (const cancellation of plan.cancel) {
      const row = rows.find((item) => item.id === cancellation.id);
      if (row && row.state === "scheduled") {
        row.state = "cancelled";
        row.reasonCode = cancellation.reasonCode;
      }
    }
    for (const insert of plan.insert) {
      rows.push({
        id: this.nextId("rem"),
        value: insert.value,
        unit: insert.unit,
        occurrenceAt: insert.occurrenceAt,
        remindAt: insert.remindAt,
        state: "scheduled",
        reasonCode: null,
        sentAt: null,
      });
    }
    this.reminders.set(eventId, rows);
  }
}

export interface FakeWrite {
  op: "insert" | "patch" | "delete";
  calendarId: string;
  eventId?: string;
  input?: GoogleEventWrite;
}

export class FakeGooglePort implements GoogleCalendarPort {
  events = new Map<string, GoogleEvent>();
  writes: FakeWrite[] = [];
  listResponses: Array<GoogleEventsSyncResult | Error> = [];
  listCalls: Array<{ calendarId: string; syncToken: string | null }> = [];
  calendars: GoogleCalendarListEntry[] = [
    { id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" },
    { id: "family@group.calendar.google.com", summary: "Family", primary: false, accessRole: "writer" },
    { id: "reader@group.calendar.google.com", summary: "Read only", primary: false, accessRole: "reader" },
  ];
  refreshError: Error | null = null;
  refreshResult: GoogleTokenResponse | null = null;
  exchangeError: Error | null = null;
  exchangeResult: GoogleTokenResponse = {
    accessToken: "access-token-1",
    expiresIn: 3600,
    refreshToken: "refresh-token-1",
    scope: "calendar.events",
  };
  userEmailValue = "ana@example.com";
  revoked: string[] = [];
  counter = 0;
  private clockMs = Date.parse("2026-12-22T10:00:00.000Z");

  private nextUpdated(): string {
    this.clockMs += 1000;
    return new Date(this.clockMs).toISOString();
  }

  private nextGoogleId(): string {
    this.counter += 1;
    return `google-${this.counter}`;
  }

  async exchangeCode(input: { code: string; redirectUri: string; clientId: string; clientSecret: string }): Promise<GoogleTokenResponse> {
    this.exchangeInput = input;
    if (this.exchangeError) throw this.exchangeError;
    return this.exchangeResult;
  }
  exchangeInput: { code: string; redirectUri: string; clientId: string; clientSecret: string } | null = null;
  async refreshAccessToken(): Promise<GoogleTokenResponse> {
    if (this.refreshError) throw this.refreshError;
    return (
      this.refreshResult ?? {
        accessToken: "access-token-refreshed",
        expiresIn: 3600,
        refreshToken: null,
      }
    );
  }
  async revokeToken(token: string): Promise<void> {
    this.revoked.push(token);
  }
  async userEmail(): Promise<string | null> {
    return this.userEmailValue;
  }
  async listCalendars(): Promise<GoogleCalendarListEntry[]> {
    return this.calendars;
  }
  async listEvents(_accessToken: string, calendarId: string, options: { syncToken: string | null }): Promise<GoogleEventsSyncResult> {
    this.listCalls.push({ calendarId, syncToken: options.syncToken });
    if (this.listResponses.length > 0) {
      const next = this.listResponses.shift()!;
      if (next instanceof Error) throw next;
      return next;
    }
    return {
      items: [...this.events.values()].map((event) => ({ ...event })),
      nextSyncToken: options.syncToken ?? "sync-1",
      truncated: false,
    };
  }
  async getEvent(_accessToken: string, _calendarId: string, eventId: string): Promise<GoogleEvent | null> {
    return this.events.get(eventId) ?? null;
  }
  async insertEvent(_accessToken: string, calendarId: string, input: GoogleEventWrite): Promise<GoogleEvent> {
    this.writes.push({ op: "insert", calendarId, input });
    const id = this.nextGoogleId();
    const updated = this.nextUpdated();
    const event: GoogleEvent = {
      id,
      status: "confirmed",
      summary: input.summary,
      description: input.description,
      start: input.start,
      end: input.end,
      recurrence: input.recurrence ?? [],
      reminders: input.reminders,
      updated,
      etag: `etag-${id}`,
    };
    this.events.set(id, event);
    return { ...event };
  }
  async patchEvent(_accessToken: string, calendarId: string, eventId: string, input: GoogleEventWrite): Promise<GoogleEvent> {
    const existing = this.events.get(eventId);
    if (!existing || existing.status === "cancelled") {
      throw new GoogleApiError(404, "notFound");
    }
    this.writes.push({ op: "patch", calendarId, eventId, input });
    const updated = this.nextUpdated();
    const next: GoogleEvent = {
      ...existing,
      summary: input.summary,
      description: input.description,
      start: input.start,
      end: input.end,
      recurrence: input.recurrence ?? [],
      reminders: input.reminders,
      updated,
      etag: `etag-${eventId}-${this.writes.length}`,
    };
    this.events.set(eventId, next);
    return { ...next };
  }
  async deleteEvent(_accessToken: string, calendarId: string, eventId: string): Promise<void> {
    this.writes.push({ op: "delete", calendarId, eventId });
    const existing = this.events.get(eventId);
    if (!existing) return;
    this.events.set(eventId, { ...existing, status: "cancelled", updated: this.nextUpdated() });
  }
  addEvent(event: Partial<GoogleEvent> & { id: string }): GoogleEvent {
    const full: GoogleEvent = {
      status: "confirmed",
      updated: "2026-12-22T11:00:00.000Z",
      etag: `etag-${event.id}`,
      ...event,
    };
    this.events.set(event.id, full);
    return full;
  }
}
