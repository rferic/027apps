import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  readGoogleOAuthConfig: vi.fn(),
  resolveGoogleOrigin: vi.fn(),
  googleRedirectUri: vi.fn((origin: string) => `${origin}/api/v1/dates/google/callback`),
  createGoogleRuntime: vi.fn(),
  createPostgresGoogleStore: vi.fn(() => ({})),
  getGoogleConnectionView: vi.fn(),
  listWritableGoogleCalendars: vi.fn(),
  selectGoogleCalendar: vi.fn(),
  disconnectGoogleCalendar: vi.fn(),
  syncNowForUser: vi.fn(),
  createGoogleOAuthState: vi.fn(),
  buildGoogleAuthUrl: vi.fn(),
  completeGoogleOAuthCallback: vi.fn(),
  runInTransaction: vi.fn((fn: (db: unknown) => Promise<unknown>) => fn({})),
}));

const infra = vi.hoisted(() => ({
  caller: { kind: "session", userId: "user-1", role: "user" } as unknown,
  scopes: ["dates:read", "dates:read_write"] as string[] | null,
  db: { query: async () => ({ rows: [] }) },
  encryption: null as unknown,
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: infra.db, encryption: infra.encryption },
  }),
  runInTransaction: (fn: (db: unknown) => Promise<unknown>) => service.runInTransaction(fn),
}));
vi.mock("@/lib/dates-google", () => ({
  readGoogleOAuthConfig: service.readGoogleOAuthConfig,
  resolveGoogleOrigin: service.resolveGoogleOrigin,
  googleRedirectUri: service.googleRedirectUri,
  createGoogleRuntime: service.createGoogleRuntime,
  revokeStoredGoogleToken: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@027apps/dates/google/store-postgres.js", () => ({
  createPostgresGoogleStore: service.createPostgresGoogleStore,
}));
vi.mock("@027apps/dates/google/connection.js", () => ({
  getGoogleConnectionView: service.getGoogleConnectionView,
  listWritableGoogleCalendars: service.listWritableGoogleCalendars,
  selectGoogleCalendar: service.selectGoogleCalendar,
  disconnectGoogleCalendar: service.disconnectGoogleCalendar,
}));
vi.mock("@027apps/dates/google/oauth.js", () => ({
  createGoogleOAuthState: service.createGoogleOAuthState,
  buildGoogleAuthUrl: service.buildGoogleAuthUrl,
  completeGoogleOAuthCallback: service.completeGoogleOAuthCallback,
}));
vi.mock("@027apps/dates/google/sync.js", () => ({ syncNowForUser: service.syncNowForUser }));
vi.mock("@027apps/dates/google/types.js", () => ({
  GoogleConnectionError: class GoogleConnectionError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));

import { GET as statusRoute } from "./status/route";
import { POST as connectRoute } from "./connect/route";
import { GET as callbackRoute } from "./callback/route";
import { POST as disconnectRoute } from "./disconnect/route";
import { GET as calendarsRoute } from "./calendars/route";
import { POST as calendarRoute } from "./calendar/route";
import { POST as syncRoute } from "./sync/route";

const runtime = {
  config: { clientId: "cid", clientSecret: "sec" },
  deps: { store: {}, port: {}, encryption: {}, clientId: "cid", clientSecret: "sec" },
};

function request(path: string, init?: RequestInit): Request {
  return new Request(`https://family.example.com${path}`, init);
}

const connectionView = {
  googleAccountEmail: "ana@example.com",
  calendarId: "primary",
  calendarSummary: null,
  status: "connected",
  lastSyncAt: null,
  lastError: null,
};

beforeEach(() => {
  for (const mock of Object.values(service)) {
    if (typeof mock === "function" && "mockReset" in mock && mock !== service.runInTransaction) {
      mock.mockReset();
    }
  }
  infra.scopes = ["dates:read", "dates:read_write"];
  infra.caller = { kind: "session", userId: "user-1", role: "user" };
  service.googleRedirectUri.mockImplementation(
    (origin: string) => `${origin}/api/v1/dates/google/callback`,
  );
  service.createPostgresGoogleStore.mockReturnValue({});
  service.runInTransaction.mockImplementation((fn: (db: unknown) => Promise<unknown>) => fn({}));
  service.readGoogleOAuthConfig.mockResolvedValue({ clientId: "cid", clientSecret: "sec" });
  service.resolveGoogleOrigin.mockResolvedValue("https://family.example.com");
  service.getGoogleConnectionView.mockResolvedValue(connectionView);
  service.createGoogleRuntime.mockResolvedValue(runtime);
  service.createGoogleOAuthState.mockResolvedValue("state-1");
  service.buildGoogleAuthUrl.mockReturnValue("https://accounts.google.com/auth?state=state-1");
  service.listWritableGoogleCalendars.mockResolvedValue([
    { id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" },
  ]);
  service.selectGoogleCalendar.mockResolvedValue(connectionView);
  service.disconnectGoogleCalendar.mockResolvedValue({ disconnected: true });
  service.syncNowForUser.mockResolvedValue({ status: "synced", pushed: 1, pulled: 0, deleted: 0 });
});

describe("Google Calendar API routes", () => {
  it("status returns configuration, redirect URI and the safe connection view without credentials", async () => {
    const response = await statusRoute(request("/api/v1/dates/google/status"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      configured: true,
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      connection: connectionView,
    });
    expect(JSON.stringify(body)).not.toContain("cid");
    expect(JSON.stringify(body)).not.toContain("sec");
  });

  it("status reports configured false when the OAuth client is missing", async () => {
    service.readGoogleOAuthConfig.mockResolvedValue(null);
    service.getGoogleConnectionView.mockResolvedValue(null);
    const response = await statusRoute(request("/api/v1/dates/google/status"));
    await expect(response.json()).resolves.toMatchObject({ configured: false, connection: null });
  });

  it("connect stores state and returns the auth URL", async () => {
    const response = await connectRoute(request("/api/v1/dates/google/connect", { method: "POST" }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      authUrl: "https://accounts.google.com/auth?state=state-1",
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
    });
    expect(service.createGoogleOAuthState).toHaveBeenCalledWith({ store: runtime.deps.store }, "user-1");
  });

  it("connect refuses when the OAuth client is not configured (409)", async () => {
    service.createGoogleRuntime.mockResolvedValue(null);
    const response = await connectRoute(request("/api/v1/dates/google/connect", { method: "POST" }));
    expect(response.status).toBe(409);
  });

  it("callback redirects to the app on success and with a bounded code on failure", async () => {
    service.completeGoogleOAuthCallback.mockResolvedValueOnce({
      ok: true,
      userId: "user-1",
      connectionId: "c1",
      email: "ana@example.com",
      calendarId: "primary",
    });
    const ok = await callbackRoute(
      request("/api/v1/dates/google/callback?state=s&code=c"),
    );
    expect(ok.status).toBe(302);
    expect(ok.headers.get("location")).toBe(
      "https://family.example.com/app/dates/google?google=connected",
    );

    service.completeGoogleOAuthCallback.mockResolvedValueOnce({ ok: false, code: "invalid_state" });
    const bad = await callbackRoute(request("/api/v1/dates/google/callback?state=x&code=y"));
    expect(bad.status).toBe(302);
    expect(bad.headers.get("location")).toBe(
      "https://family.example.com/app/dates/google?google=error&code=invalid_state",
    );
  });

  it("callback reports not_configured without calling Google", async () => {
    service.createGoogleRuntime.mockResolvedValue(null);
    const response = await callbackRoute(request("/api/v1/dates/google/callback?state=x"));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("code=not_configured");
    expect(service.completeGoogleOAuthCallback).not.toHaveBeenCalled();
  });

  it("disconnect and calendars use the caller's connection", async () => {
    const disconnect = await disconnectRoute(
      request("/api/v1/dates/google/disconnect", { method: "POST" }),
    );
    await expect(disconnect.json()).resolves.toEqual({ disconnected: true });
    expect(service.disconnectGoogleCalendar).toHaveBeenCalledWith(runtime.deps, "user-1");

    const calendars = await calendarsRoute(request("/api/v1/dates/google/calendars"));
    await expect(calendars.json()).resolves.toEqual({
      calendars: [{ id: "ana@example.com", summary: "Ana", primary: true, accessRole: "owner" }],
    });
  });

  it("calendar validates the body and maps invalid calendars to 400", async () => {
    const bad = await calendarRoute(
      request("/api/v1/dates/google/calendar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarId: "" }),
      }),
    );
    expect(bad.status).toBe(400);

    const good = await calendarRoute(
      request("/api/v1/dates/google/calendar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarId: "cal-1" }),
      }),
    );
    expect(good.status).toBe(200);
    await expect(good.json()).resolves.toEqual({ connection: connectionView });
    expect(service.selectGoogleCalendar).toHaveBeenCalledWith(runtime.deps, "user-1", "cal-1");
  });

  it("sync returns the outcome and connection, and maps busy as a result", async () => {
    service.syncNowForUser.mockResolvedValueOnce({
      status: "busy",
      pushed: 0,
      pulled: 0,
      deleted: 0,
    });
    const response = await syncRoute(request("/api/v1/dates/google/sync", { method: "POST" }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      result: { status: "busy", pushed: 0, pulled: 0, deleted: 0 },
      connection: connectionView,
    });
  });

  it("rejects callers without the dates module grant", async () => {
    infra.scopes = null;
    const response = await statusRoute(request("/api/v1/dates/google/status"));
    expect(response.status).toBe(403);
  });
});
