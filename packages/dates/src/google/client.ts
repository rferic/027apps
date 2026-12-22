/**
 * Real Google Calendar / OAuth HTTP client (owner decision 232).
 *
 * Thin wrapper around `fetch` with explicit timeouts, bounded pagination and
 * no echoing of credentials in errors. Tests never call the real network: they
 * inject a fake `GoogleCalendarPort`.
 */

import {
  GoogleApiError,
  type GoogleCalendarListEntry,
  type GoogleCalendarPort,
  type GoogleEvent,
  type GoogleEventDateTime,
  type GoogleEventWrite,
  type GoogleEventsSyncResult,
  type GoogleTokenResponse,
} from "./types";

const TIMEOUT_MS = 15_000;
const MAX_EVENT_PAGES = 10;
const MAX_CALENDAR_PAGES = 5;
const PAGE_SIZE = 250;

export interface GoogleHttpOptions {
  fetch?: typeof fetch;
  clientId: string;
  clientSecret: string;
}

const EVENT_FIELDS =
  "nextPageToken,nextSyncToken,items(id,status,summary,description,start,end,recurrence,recurringEventId,reminders,updated,etag)";

function timeoutSignal(): AbortSignal {
  return AbortSignal.timeout(TIMEOUT_MS);
}

async function readErrorCode(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `http_${response.status}`;
    const body = JSON.parse(text) as {
      error?: string | { message?: string; status?: string };
    };
    if (typeof body.error === "string") return body.error.slice(0, 80);
    if (body.error && typeof body.error === "object") {
      const message = body.error.status ?? body.error.message;
      if (typeof message === "string") return message.slice(0, 80);
    }
  } catch {
    // A non-JSON error body is never echoed.
  }
  return `http_${response.status}`;
}

function asDateTime(value: unknown): GoogleEventDateTime | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  return {
    date: typeof record.date === "string" ? record.date : null,
    dateTime: typeof record.dateTime === "string" ? record.dateTime : null,
    timeZone: typeof record.timeZone === "string" ? record.timeZone : null,
  };
}

function asEvent(value: unknown): GoogleEvent {
  const record = (value ?? {}) as Record<string, unknown>;
  const remindersRaw = record.reminders;
  const reminders =
    remindersRaw && typeof remindersRaw === "object"
      ? {
          useDefault: (remindersRaw as Record<string, unknown>).useDefault === true,
          overrides: Array.isArray((remindersRaw as Record<string, unknown>).overrides)
            ? ((remindersRaw as Record<string, unknown>).overrides as Array<Record<string, unknown>>).map(
                (entry) => ({
                  method: typeof entry.method === "string" ? entry.method : null,
                  minutes: typeof entry.minutes === "number" ? entry.minutes : null,
                }),
              )
            : [],
        }
      : null;
  return {
    id: String(record.id ?? ""),
    status: typeof record.status === "string" ? record.status : null,
    summary: typeof record.summary === "string" ? record.summary : null,
    description: typeof record.description === "string" ? record.description : null,
    start: asDateTime(record.start),
    end: asDateTime(record.end),
    recurrence: Array.isArray(record.recurrence)
      ? (record.recurrence as unknown[]).filter((line): line is string => typeof line === "string")
      : null,
    recurringEventId:
      typeof record.recurringEventId === "string" ? record.recurringEventId : null,
    reminders,
    updated: typeof record.updated === "string" ? record.updated : null,
    etag: typeof record.etag === "string" ? record.etag : null,
  };
}

function asTokenResponse(value: unknown): GoogleTokenResponse {
  const record = (value ?? {}) as Record<string, unknown>;
  const accessToken = record.access_token;
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new GoogleApiError(500, "invalid_token_response");
  }
  const expiresIn = typeof record.expires_in === "number" ? record.expires_in : 3600;
  return {
    accessToken,
    expiresIn,
    refreshToken: typeof record.refresh_token === "string" ? record.refresh_token : null,
    scope: typeof record.scope === "string" ? record.scope : null,
  };
}

export function createGoogleCalendarClient(options: GoogleHttpOptions): GoogleCalendarPort {
  const doFetch = options.fetch ?? fetch;

  async function request(url: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await doFetch(url, { ...init, signal: timeoutSignal() });
    } catch {
      throw new GoogleApiError(0, "network_error");
    }
  }

  async function postForm(url: string, params: Record<string, string>): Promise<Response> {
    return request(url, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: new URLSearchParams(params).toString(),
    });
  }

  async function authGet(url: string, accessToken: string): Promise<Response> {
    return request(url, {
      method: "GET",
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
    });
  }

  async function authJson(
    url: string,
    accessToken: string,
    method: "POST" | "PATCH",
    body: GoogleEventWrite,
  ): Promise<Response> {
    return request(url, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  }

  return {
    async exchangeCode(input) {
      const response = await postForm("https://oauth2.googleapis.com/token", {
        grant_type: "authorization_code",
        code: input.code,
        client_id: input.clientId,
        client_secret: input.clientSecret,
        redirect_uri: input.redirectUri,
      });
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
      return asTokenResponse(await response.json());
    },
    async refreshAccessToken(input) {
      const response = await postForm("https://oauth2.googleapis.com/token", {
        grant_type: "refresh_token",
        refresh_token: input.refreshToken,
        client_id: input.clientId,
        client_secret: input.clientSecret,
      });
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
      return asTokenResponse(await response.json());
    },
    async revokeToken(token) {
      const response = await postForm("https://oauth2.googleapis.com/revoke", { token });
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
    },
    async userEmail(accessToken) {
      const response = await authGet("https://openidconnect.googleapis.com/v1/userinfo", accessToken);
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
      const body = (await response.json()) as { email?: unknown };
      return typeof body.email === "string" ? body.email : null;
    },
    async listCalendars(accessToken) {
      const calendars: GoogleCalendarListEntry[] = [];
      let pageToken: string | null = null;
      for (let page = 0; page < MAX_CALENDAR_PAGES; page += 1) {
        const url = new URL("https://www.googleapis.com/calendar/v3/users/me/calendarList");
        url.searchParams.set("maxResults", String(PAGE_SIZE));
        url.searchParams.set("showHidden", "true");
        url.searchParams.set("fields", "nextPageToken,items(id,summary,primary,accessRole)");
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const response = await authGet(url.toString(), accessToken);
        if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
        const body = (await response.json()) as {
          items?: Array<Record<string, unknown>>;
          nextPageToken?: string;
        };
        for (const item of body.items ?? []) {
          if (typeof item.id !== "string" || item.id.length === 0) continue;
          calendars.push({
            id: item.id,
            summary: typeof item.summary === "string" ? item.summary : item.id,
            primary: item.primary === true,
            accessRole: typeof item.accessRole === "string" ? item.accessRole : "reader",
          });
        }
        pageToken = typeof body.nextPageToken === "string" ? body.nextPageToken : null;
        if (!pageToken) break;
      }
      return calendars;
    },
    async listEvents(accessToken, calendarId, opts): Promise<GoogleEventsSyncResult> {
      const items: GoogleEvent[] = [];
      let pageToken: string | null = null;
      let nextSyncToken: string | null = null;
      let truncated = false;
      for (let page = 0; page < MAX_EVENT_PAGES; page += 1) {
        const url = new URL(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
        );
        url.searchParams.set("maxResults", String(PAGE_SIZE));
        url.searchParams.set("singleEvents", "false");
        url.searchParams.set("fields", EVENT_FIELDS);
        if (opts.syncToken) {
          url.searchParams.set("syncToken", opts.syncToken);
          url.searchParams.set("showDeleted", "true");
        }
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const response = await authGet(url.toString(), accessToken);
        if (!response.ok) {
          const code = await readErrorCode(response);
          if (response.status === 410 || code === "fullSyncRequired") {
            throw new GoogleApiError(410, "fullSyncRequired");
          }
          throw new GoogleApiError(response.status, code);
        }
        const body = (await response.json()) as {
          items?: unknown[];
          nextPageToken?: string;
          nextSyncToken?: string;
        };
        for (const raw of body.items ?? []) items.push(asEvent(raw));
        pageToken = typeof body.nextPageToken === "string" ? body.nextPageToken : null;
        if (typeof body.nextSyncToken === "string") nextSyncToken = body.nextSyncToken;
        if (!pageToken) {
          truncated = false;
          break;
        }
        if (page === MAX_EVENT_PAGES - 1) {
          truncated = true;
          nextSyncToken = null;
        }
      }
      return { items, nextSyncToken: truncated ? null : nextSyncToken, truncated };
    },
    async getEvent(accessToken, calendarId, eventId) {
      const response = await authGet(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?fields=id,status,summary,description,start,end,recurrence,recurringEventId,reminders,updated,etag`,
        accessToken,
      );
      if (response.status === 404 || response.status === 410) return null;
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
      return asEvent(await response.json());
    },
    async insertEvent(accessToken, calendarId, input) {
      const response = await authJson(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=none&fields=id,status,summary,description,start,end,recurrence,reminders,updated,etag`,
        accessToken,
        "POST",
        input,
      );
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
      return asEvent(await response.json());
    },
    async patchEvent(accessToken, calendarId, eventId, input) {
      const response = await authJson(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=none&fields=id,status,summary,description,start,end,recurrence,reminders,updated,etag`,
        accessToken,
        "PATCH",
        input,
      );
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
      return asEvent(await response.json());
    },
    async deleteEvent(accessToken, calendarId, eventId) {
      const response = await request(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=none`,
        {
          method: "DELETE",
          headers: { authorization: `Bearer ${accessToken}` },
        },
      );
      if (response.status === 404 || response.status === 410) return;
      if (!response.ok) throw new GoogleApiError(response.status, await readErrorCode(response));
    },
  };
}
