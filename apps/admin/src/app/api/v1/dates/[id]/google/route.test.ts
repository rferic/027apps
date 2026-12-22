import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  readGoogleOAuthConfig: vi.fn(),
  createGoogleRuntime: vi.fn(),
  createPostgresGoogleStore: vi.fn(),
  getGoogleConnectionView: vi.fn(),
  getGoogleEventSyncState: vi.fn(),
  selectGoogleEvent: vi.fn(),
  unselectGoogleEvent: vi.fn(),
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
  createGoogleRuntime: service.createGoogleRuntime,
}));
vi.mock("@027apps/dates/google/store-postgres.js", () => ({
  createPostgresGoogleStore: service.createPostgresGoogleStore,
}));
vi.mock("@027apps/dates/google/connection.js", () => ({
  getGoogleConnectionView: service.getGoogleConnectionView,
}));
vi.mock("@027apps/dates/google/selection.js", () => ({
  getGoogleEventSyncState: service.getGoogleEventSyncState,
  selectGoogleEvent: service.selectGoogleEvent,
  unselectGoogleEvent: service.unselectGoogleEvent,
}));
vi.mock("@027apps/dates/google/types.js", () => ({
  GoogleConnectionError: class GoogleConnectionError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));

import { DELETE, GET, POST } from "./route";

const EVENT_ID = "10000000-0000-4000-8000-000000000001";
const runtime = {
  config: { clientId: "cid", clientSecret: "sec" },
  deps: { store: { store: true }, port: {}, encryption: {}, clientId: "cid", clientSecret: "sec" },
};
const connectionView = {
  googleAccountEmail: "ana@example.com",
  calendarId: "primary",
  calendarSummary: null,
  status: "connected",
  lastSyncAt: null,
  lastError: null,
};
const syncState = {
  selected: false,
  calendarId: null,
  calendarSummary: null,
  googleEventId: null,
  status: "not_selected",
  lastError: null,
  lastSyncedAt: null,
};

function request(path: string, init?: RequestInit): Request {
  return new Request(`https://family.example.com${path}`, init);
}

const params = (id = EVENT_ID) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  for (const mock of Object.values(service)) {
    if (typeof mock === "function" && "mockReset" in mock && mock !== service.runInTransaction) {
      mock.mockReset();
    }
  }
  infra.scopes = ["dates:read", "dates:read_write"];
  infra.caller = { kind: "session", userId: "user-1", role: "user" };
  service.runInTransaction.mockImplementation((fn: (db: unknown) => Promise<unknown>) => fn({}));
  service.readGoogleOAuthConfig.mockResolvedValue({ clientId: "cid", clientSecret: "sec" });
  service.createGoogleRuntime.mockResolvedValue(runtime);
  service.createPostgresGoogleStore.mockReturnValue({
    getVisibleEvent: async () => ({ id: EVENT_ID }),
  });
  service.getGoogleConnectionView.mockResolvedValue(connectionView);
  service.getGoogleEventSyncState.mockResolvedValue(syncState);
  service.selectGoogleEvent.mockResolvedValue({ ...syncState, selected: true, status: "synced" });
  service.unselectGoogleEvent.mockResolvedValue(syncState);
});

describe("per-event Google Calendar API routes", () => {
  it("GET returns configuration, connection and the caller's sync state for a visible event", async () => {
    const response = await GET(request(`/api/v1/dates/${EVENT_ID}/google`), params());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      configured: true,
      connection: connectionView,
      sync: syncState,
    });
  });

  it("GET reports configured false when OAuth is missing and 404 for a hidden or malformed event", async () => {
    service.readGoogleOAuthConfig.mockResolvedValue(null);
    service.getGoogleConnectionView.mockResolvedValue(null);
    const notConfigured = await GET(request(`/api/v1/dates/${EVENT_ID}/google`), params());
    await expect(notConfigured.json()).resolves.toMatchObject({
      configured: false,
      connection: null,
    });

    service.createPostgresGoogleStore.mockReturnValueOnce({
      getVisibleEvent: async () => null,
    });
    const hidden = await GET(request(`/api/v1/dates/${EVENT_ID}/google`), params());
    expect(hidden.status).toBe(404);

    const malformed = await GET(request("/api/v1/dates/nope/google"), params("nope"));
    expect(malformed.status).toBe(404);
  });

  it("POST selects the event with the requested calendar and returns the new state", async () => {
    const response = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarId: "family-1" }),
      }),
      params(),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      configured: true,
      sync: { selected: true, status: "synced" },
    });
    expect(service.selectGoogleEvent).toHaveBeenCalledWith(
      runtime.deps,
      "user-1",
      EVENT_ID,
      "family-1",
    );
  });

  it("POST accepts an empty body to use the connection's default calendar", async () => {
    const response = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, { method: "POST" }),
      params(),
    );
    expect(response.status).toBe(200);
    expect(service.selectGoogleEvent).toHaveBeenCalledWith(
      runtime.deps,
      "user-1",
      EVENT_ID,
      undefined,
    );
  });

  it("POST validates the body and maps service errors", async () => {
    const { GoogleConnectionError } = await import("@027apps/dates/google/types.js");
    const invalidJson = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
      params(),
    );
    expect(invalidJson.status).toBe(400);

    const extra = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarId: "cal-1", extra: true }),
      }),
      params(),
    );
    expect(extra.status).toBe(400);

    service.selectGoogleEvent.mockRejectedValueOnce(new GoogleConnectionError("invalid_calendar"));
    const invalidCalendar = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      params(),
    );
    expect(invalidCalendar.status).toBe(400);

    service.selectGoogleEvent.mockRejectedValueOnce(new GoogleConnectionError("needs_reauth"));
    const reauth = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, { method: "POST" }),
      params(),
    );
    expect(reauth.status).toBe(409);
    await expect(reauth.json()).resolves.toMatchObject({ error: { code: "conflict", details: { reason: "needs_reauth" } } });

    service.selectGoogleEvent.mockRejectedValueOnce(new GoogleConnectionError("not_found"));
    const hidden = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, { method: "POST" }),
      params(),
    );
    expect(hidden.status).toBe(404);

    service.createGoogleRuntime.mockResolvedValueOnce(null);
    const unconfigured = await POST(
      request(`/api/v1/dates/${EVENT_ID}/google`, { method: "POST" }),
      params(),
    );
    expect(unconfigured.status).toBe(409);
    await expect(unconfigured.json()).resolves.toMatchObject({ error: { code: "conflict", details: { reason: "not_configured" } } });
  });

  it("DELETE unselects via the runtime and still cleans locally when OAuth is unconfigured", async () => {
    const response = await DELETE(
      request(`/api/v1/dates/${EVENT_ID}/google`, { method: "DELETE" }),
      params(),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      configured: true,
      connection: connectionView,
      sync: syncState,
    });
    expect(service.unselectGoogleEvent).toHaveBeenCalledWith(
      runtime.deps,
      "user-1",
      EVENT_ID,
    );

    service.createGoogleRuntime.mockResolvedValueOnce(null);
    service.createPostgresGoogleStore.mockReturnValueOnce({
      getVisibleEvent: async () => ({ id: EVENT_ID }),
    });
    const offline = await DELETE(
      request(`/api/v1/dates/${EVENT_ID}/google`, { method: "DELETE" }),
      params(),
    );
    expect(offline.status).toBe(200);
    const deps = service.unselectGoogleEvent.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(deps).toMatchObject({ clientId: "", clientSecret: "" });
    expect(typeof (deps.port as { deleteEvent: unknown }).deleteEvent).toBe("function");
  });

  it("rejects callers without the dates scopes", async () => {
    infra.scopes = null;
    const response = await GET(request(`/api/v1/dates/${EVENT_ID}/google`), params());
    expect(response.status).toBe(403);
  });
});
