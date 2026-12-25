/**
 * Shared types for the Dates Google Calendar sync (owner decision 232).
 *
 * The engine talks to Google through `GoogleCalendarPort` and to persistence
 * through `GoogleSyncStore`; both are injected so the whole sync ruleset is
 * tested with an in-memory store and a fake Google API, never the network.
 */

import type { EventReminderSpec } from "@027apps/core/api/event-links.js";
import type { ArmRemindersPlan, ReminderRow } from "../domain/reminders";

export type GoogleConnectionStatus = "connected" | "needs_reauth";

export interface GoogleEventDateTime {
  date?: string | null;
  dateTime?: string | null;
  timeZone?: string | null;
}

export interface GoogleEventReminderOverride {
  method?: string | null;
  minutes?: number | null;
}

export interface GoogleEventReminders {
  useDefault?: boolean | null;
  overrides?: readonly GoogleEventReminderOverride[] | null;
}

export interface GoogleEvent {
  id: string;
  status?: string | null;
  summary?: string | null;
  description?: string | null;
  start?: GoogleEventDateTime | null;
  end?: GoogleEventDateTime | null;
  recurrence?: readonly string[] | null;
  recurringEventId?: string | null;
  reminders?: GoogleEventReminders | null;
  updated?: string | null;
  etag?: string | null;
}

export interface GoogleEventWrite {
  summary: string;
  description: string | null;
  start: GoogleEventDateTime;
  end: GoogleEventDateTime;
  reminders: {
    useDefault: false;
    overrides: Array<{ method: "popup"; minutes: number }>;
  };
  recurrence?: string[];
}

export interface GoogleCalendarListEntry {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: string;
}

export interface GoogleTokenResponse {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string | null;
  scope?: string | null;
}

export interface GoogleEventsSyncResult {
  items: GoogleEvent[];
  nextSyncToken: string | null;
  truncated: boolean;
}

export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? `google_api_${status}`);
    this.name = "GoogleApiError";
  }
}

export interface GoogleCalendarPort {
  exchangeCode(input: {
    code: string;
    redirectUri: string;
    clientId: string;
    clientSecret: string;
  }): Promise<GoogleTokenResponse>;
  refreshAccessToken(input: {
    refreshToken: string;
    clientId: string;
    clientSecret: string;
  }): Promise<GoogleTokenResponse>;
  revokeToken(token: string): Promise<void>;
  userEmail(accessToken: string): Promise<string | null>;
  listCalendars(accessToken: string): Promise<GoogleCalendarListEntry[]>;
  listEvents(
    accessToken: string,
    calendarId: string,
    options: { syncToken: string | null },
  ): Promise<GoogleEventsSyncResult>;
  getEvent(
    accessToken: string,
    calendarId: string,
    eventId: string,
  ): Promise<GoogleEvent | null>;
  insertEvent(
    accessToken: string,
    calendarId: string,
    input: GoogleEventWrite,
  ): Promise<GoogleEvent>;
  patchEvent(
    accessToken: string,
    calendarId: string,
    eventId: string,
    input: GoogleEventWrite,
  ): Promise<GoogleEvent>;
  deleteEvent(accessToken: string, calendarId: string, eventId: string): Promise<void>;
}

export interface GoogleConnectionRecord {
  id: string;
  userId: string;
  googleAccountEmail: string | null;
  calendarId: string;
  calendarSummary: string | null;
  status: GoogleConnectionStatus;
  lastSyncAt: string | null;
  lastError: string | null;
  refreshTokenEncrypted: string;
  accessTokenEncrypted: string | null;
  accessTokenExpiresAt: string | null;
  syncToken: string | null;
  claimedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the API and PWA see: never a token, encrypted or plain. */
export interface GoogleConnectionView {
  googleAccountEmail: string | null;
  calendarId: string;
  calendarSummary: string | null;
  status: GoogleConnectionStatus;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface SaveGoogleConnectionInput {
  connectionId: string;
  userId: string;
  googleAccountEmail: string | null;
  calendarId: string;
  calendarSummary: string | null;
  refreshTokenEncrypted: string;
  accessTokenEncrypted: string | null;
  accessTokenExpiresAt: string | null;
  now: string;
}

export interface GoogleSelectionRecord {
  id: string;
  userId: string;
  eventId: string;
  calendarId: string;
  calendarSummary: string | null;
  state: "selected" | "error";
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertGoogleSelectionInput {
  userId: string;
  eventId: string;
  calendarId: string;
  calendarSummary: string | null;
  state?: "selected" | "error";
  lastError?: string | null;
  now: string;
}

export interface SelectedEventRecord {
  selection: GoogleSelectionRecord;
  event: SyncedEventRecord | null;
  /** The user is the creator or a participant with a user_id, and the event is active. */
  canAccess: boolean;
}

export type GoogleEventSyncStatus =
  | "not_connected"
  | "not_selected"
  | "pending"
  | "synced"
  | "needs_reauth"
  | "error";

/** The caller's own Google Calendar sync state for one event. */
export interface GoogleEventSyncState {
  selected: boolean;
  calendarId: string | null;
  calendarSummary: string | null;
  googleEventId: string | null;
  status: GoogleEventSyncStatus;
  lastError: string | null;
  lastSyncedAt: string | null;
}

export interface GoogleLinkRecord {
  id: string;
  userId: string;
  eventId: string;
  calendarId: string;
  googleEventId: string;
  googleEtag: string | null;
  googleUpdatedAt: string | null;
  syncedHash: string;
  lastSyncedAt: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InsertGoogleLink {
  userId: string;
  eventId: string;
  calendarId: string;
  googleEventId: string;
  googleEtag: string | null;
  googleUpdatedAt: string | null;
  syncedHash: string;
  lastSyncedAt: string;
}

export interface SyncedEventRecord {
  id: string;
  title: string;
  kind: string;
  recurrence: "none" | "yearly";
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  notes: string | null;
  reminderSpec: EventReminderSpec[];
  createdBy: string | null;
  lastEditedAt: string | null;
  updatedAt: string;
  archivedAt: string | null;
  dismissedAt: string | null;
}

export interface InsertSyncedEvent {
  title: string;
  kind: "google";
  recurrence: "none" | "yearly";
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  notes: string | null;
  reminderSpec: EventReminderSpec[];
  createdBy: string;
  lastEditedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateSyncedEvent {
  title: string;
  recurrence: "none" | "yearly";
  allDay: boolean;
  startsOn: string | null;
  endsOn: string | null;
  startsAt: string;
  endsAt: string | null;
  tz: string;
  notes: string | null;
  reminderSpec: EventReminderSpec[];
  lastEditedAt: string;
  updatedAt: string;
}

export interface GoogleSyncSettings {
  tz: string;
  maxReminders: number;
}

export type GoogleConnectionErrorCode =
  | "not_connected"
  | "needs_reauth"
  | "invalid_calendar"
  | "not_found"
  | "not_configured"
  | "busy"
  | "failed";

export class GoogleConnectionError extends Error {
  constructor(readonly code: GoogleConnectionErrorCode, message?: string) {
    super(message ?? code);
    this.name = "GoogleConnectionError";
  }
}

export interface GoogleSyncStore {
  pruneOAuthStates(now: string): Promise<void>;
  insertOAuthState(row: {
    state: string;
    userId: string;
    expiresAt: string;
    createdAt: string;
  }): Promise<void>;
  consumeOAuthState(state: string, now: string): Promise<{ userId: string } | null>;

  loadConnectionByUser(userId: string): Promise<GoogleConnectionRecord | null>;
  saveConnection(input: SaveGoogleConnectionInput): Promise<GoogleConnectionRecord>;
  updateConnectionMeta(
    connectionId: string,
    patch: {
      googleAccountEmail?: string | null;
      calendarId?: string;
      calendarSummary?: string | null;
      status?: GoogleConnectionStatus;
      lastSyncAt?: string | null;
      lastError?: string | null;
      updatedAt: string;
    },
  ): Promise<void>;
  updateCredentials(
    connectionId: string,
    patch: {
      refreshTokenEncrypted?: string;
      accessTokenEncrypted?: string | null;
      accessTokenExpiresAt?: string | null;
      syncToken?: string | null;
      claimedAt?: string | null;
      updatedAt: string;
    },
  ): Promise<void>;
  deleteConnection(userId: string): Promise<void>;
  claimConnectionForUser(
    userId: string,
    now: string,
    staleBefore: string,
  ): Promise<GoogleConnectionRecord | null>;
  claimDueConnection(
    now: string,
    staleBefore: string,
    excludeIds?: readonly string[],
  ): Promise<GoogleConnectionRecord | null>;
  releaseClaim(connectionId: string, now: string): Promise<void>;

  listLinks(userId: string): Promise<GoogleLinkRecord[]>;
  loadLink(userId: string, eventId: string): Promise<GoogleLinkRecord | null>;
  insertLink(link: InsertGoogleLink): Promise<GoogleLinkRecord>;
  updateLink(
    linkId: string,
    patch: {
      calendarId?: string;
      googleEventId?: string;
      googleEtag?: string | null;
      googleUpdatedAt?: string | null;
      syncedHash?: string;
      lastSyncedAt?: string;
      deletedAt?: string | null;
      updatedAt: string;
    },
  ): Promise<void>;
  deleteLink(linkId: string): Promise<void>;
  deleteLinksForUser(userId: string): Promise<void>;
  deleteLinksOutsideCalendar(userId: string, calendarId: string): Promise<void>;

  listSelections(userId: string): Promise<GoogleSelectionRecord[]>;
  loadSelection(userId: string, eventId: string): Promise<GoogleSelectionRecord | null>;
  upsertSelection(input: UpsertGoogleSelectionInput): Promise<GoogleSelectionRecord>;
  updateSelection(
    selectionId: string,
    patch: {
      calendarId?: string;
      calendarSummary?: string | null;
      state?: "selected" | "error";
      lastError?: string | null;
      updatedAt: string;
    },
  ): Promise<void>;
  deleteSelection(userId: string, eventId: string): Promise<void>;
  /** Selections joined with their event (null event if deleted) and audience access. */
  listSelectedEvents(userId: string): Promise<SelectedEventRecord[]>;
  /** One active event visible to the user (creator or participant with a user_id). */
  getVisibleEvent(userId: string, eventId: string): Promise<SyncedEventRecord | null>;

  readSettings(): Promise<GoogleSyncSettings>;
  listOwnedEvents(userId: string): Promise<SyncedEventRecord[]>;
  getEvent(eventId: string): Promise<SyncedEventRecord | null>;
  insertEvent(input: InsertSyncedEvent): Promise<SyncedEventRecord>;
  updateEvent(eventId: string, input: UpdateSyncedEvent): Promise<SyncedEventRecord>;
  archiveEvent(eventId: string, now: string): Promise<void>;
  archiveImportedGoogleEvents(userId: string, now: string): Promise<void>;
  loadReminderRows(eventId: string): Promise<ReminderRow[]>;
  applyReminderPlan(eventId: string, plan: ArmRemindersPlan): Promise<void>;
}
