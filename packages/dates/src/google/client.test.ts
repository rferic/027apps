import { describe, expect, it } from "vitest";
import { createGoogleCalendarClient } from "./client";
import { GoogleApiError } from "./types";

interface Call {
  url: string;
  method: string;
  body: string | null;
  headers: Record<string, string>;
}

function fakeFetch(responses: Array<Response | (() => Response)>) {
  const calls: Call[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headers: Record<string, string> = {};
    for (const [key, value] of new Headers(init?.headers).entries()) headers[key] = value;
    calls.push({
      url,
      method: (init?.method ?? "GET").toUpperCase(),
      body: typeof init?.body === "string" ? init.body : null,
      headers,
    });
    const next = responses.shift();
    if (!next) throw new Error("unexpected fetch");
    return typeof next === "function" ? next() : next;
  }) as typeof fetch;
  return { fetchFn, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Google Calendar HTTP client", () => {
  it("exchanges and refreshes tokens with form posts and maps error codes", async () => {
    const { fetchFn, calls } = fakeFetch([
      json({ access_token: "a1", expires_in: 3600, refresh_token: "r1" }),
      json({ error: "invalid_grant" }, 400),
    ]);
    const client = createGoogleCalendarClient({ fetch: fetchFn, clientId: "cid", clientSecret: "sec" });
    const tokens = await client.exchangeCode({
      code: "code-1",
      redirectUri: "https://x.test/cb",
      clientId: "cid",
      clientSecret: "sec",
    });
    expect(tokens).toMatchObject({ accessToken: "a1", expiresIn: 3600, refreshToken: "r1" });
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
    expect(calls[0]!.headers["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body!))).toEqual({
      grant_type: "authorization_code",
      code: "code-1",
      redirect_uri: "https://x.test/cb",
      client_id: "cid",
      client_secret: "sec",
    });
    await expect(
      client.refreshAccessToken({ refreshToken: "r1", clientId: "cid", clientSecret: "sec" }),
    ).rejects.toMatchObject({ status: 400, code: "invalid_grant" });
  });

  it("revokes tokens with a form post and reads the account email", async () => {
    const { fetchFn, calls } = fakeFetch([
      new Response("", { status: 200 }),
      json({ email: "ana@example.com" }),
    ]);
    const client = createGoogleCalendarClient({ fetch: fetchFn, clientId: "cid", clientSecret: "sec" });
    await client.revokeToken("r1");
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/revoke");
    expect(calls[0]!.body).toBe("token=r1");
    await expect(client.userEmail("a1")).resolves.toBe("ana@example.com");
    expect(calls[1]!.headers.authorization).toBe("Bearer a1");
  });

  it("lists calendars with pagination and events with syncToken/showDeleted", async () => {
    const { fetchFn, calls } = fakeFetch([
      json({
        items: [{ id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" }],
        nextPageToken: "p2",
      }),
      json({ items: [{ id: "family@group", summary: "Family", accessRole: "writer" }] }),
      json({
        items: [
          {
            id: "g1",
            status: "confirmed",
            summary: "Trip",
            start: { date: "2027-01-02" },
            end: { date: "2027-01-05" },
            reminders: { overrides: [{ method: "popup", minutes: 60 }] },
          },
        ],
        nextSyncToken: "sync-next",
      }),
    ]);
    const client = createGoogleCalendarClient({ fetch: fetchFn, clientId: "cid", clientSecret: "sec" });
    const calendars = await client.listCalendars("a1");
    expect(calendars.map((entry) => entry.id)).toEqual(["ana@example.com", "family@group"]);
    expect(calls[1]!.url).toContain("pageToken=p2");
    const result = await client.listEvents("a1", "ana@example.com", { syncToken: "sync-old" });
    expect(result.nextSyncToken).toBe("sync-next");
    expect(result.truncated).toBe(false);
    expect(result.items[0]).toMatchObject({ id: "g1", summary: "Trip" });
    const eventUrl = new URL(calls[2]!.url);
    expect(eventUrl.pathname).toBe("/calendar/v3/calendars/ana%40example.com/events");
    expect(eventUrl.searchParams.get("syncToken")).toBe("sync-old");
    expect(eventUrl.searchParams.get("showDeleted")).toBe("true");
    expect(eventUrl.searchParams.get("singleEvents")).toBe("false");
  });

  it("maps 410 to a full-resync error and treats a 404 delete as success", async () => {
    const { fetchFn, calls } = fakeFetch([
      json({ error: { status: "fullSyncRequired" } }, 410),
      new Response(null, { status: 404 }),
    ]);
    const client = createGoogleCalendarClient({ fetch: fetchFn, clientId: "cid", clientSecret: "sec" });
    await expect(
      client.listEvents("a1", "primary", { syncToken: "stale" }),
    ).rejects.toMatchObject({ status: 410, code: "fullSyncRequired" });
    await expect(client.deleteEvent("a1", "primary", "g1")).resolves.toBeUndefined();
    expect(calls[1]!.method).toBe("DELETE");
    expect(calls[1]!.url).toContain("sendUpdates=none");
  });

  it("creates and patches events with sendUpdates=none and never attendees", async () => {
    const { fetchFn, calls } = fakeFetch([
      json({ id: "g1", summary: "X", updated: "2026-12-22T10:00:00Z", etag: "e1" }),
      json({ id: "g1", summary: "Y", updated: "2026-12-22T11:00:00Z", etag: "e2" }, 200),
      json({ error: { status: "notFound" } }, 404),
    ]);
    const client = createGoogleCalendarClient({ fetch: fetchFn, clientId: "cid", clientSecret: "sec" });
    const write = {
      summary: "X",
      description: null,
      start: { dateTime: "2027-01-10T18:00:00.000Z", timeZone: "Europe/Madrid" },
      end: { dateTime: "2027-01-10T19:00:00.000Z", timeZone: "Europe/Madrid" },
      reminders: { useDefault: false as const, overrides: [{ method: "popup" as const, minutes: 60 }] },
      recurrence: [],
    };
    const created = await client.insertEvent("a1", "primary", write);
    expect(created.id).toBe("g1");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toContain("sendUpdates=none");
    expect(JSON.parse(calls[0]!.body!)).toEqual(write);
    expect(calls[0]!.body).not.toContain("attendees");
    const patched = await client.patchEvent("a1", "primary", "g1", { ...write, summary: "Y" });
    expect(patched.etag).toBe("e2");
    expect(calls[1]!.method).toBe("PATCH");
    await expect(client.patchEvent("a1", "primary", "g1", write)).rejects.toBeInstanceOf(GoogleApiError);
  });
});
