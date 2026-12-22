import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  hasDatesAccess: vi.fn(),
  getInfra: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  createGoogleRuntime: vi.fn(),
  resolveGoogleOrigin: vi.fn(),
  requestOrigin: vi.fn(),
  createState: vi.fn(),
  buildAuthUrl: vi.fn(),
  selectCalendar: vi.fn(),
  disconnect: vi.fn(),
  syncNow: vi.fn(),
  deleteConnection: vi.fn(),
  loadConnectionByUser: vi.fn(),
  runInTransaction: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/dates", () => ({ hasDatesAccess: mocks.hasDatesAccess }));
vi.mock("@/lib/request-origin", () => ({ requestOrigin: mocks.requestOrigin }));
vi.mock("@/lib/api/door", () => ({
  getInfra: mocks.getInfra,
  runInTransaction: mocks.runInTransaction,
}));
vi.mock("@/lib/dates-google", () => ({
  createGoogleRuntime: mocks.createGoogleRuntime,
  googleRedirectUri: (origin: string) => `${origin}/api/v1/dates/google/callback`,
  resolveGoogleOrigin: mocks.resolveGoogleOrigin,
  revokeStoredGoogleToken: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@027apps/dates/google/oauth.js", () => ({
  createGoogleOAuthState: mocks.createState,
  buildGoogleAuthUrl: mocks.buildAuthUrl,
}));
vi.mock("@027apps/dates/google/connection.js", () => ({
  selectGoogleCalendar: mocks.selectCalendar,
  disconnectGoogleCalendar: mocks.disconnect,
}));
vi.mock("@027apps/dates/google/sync.js", () => ({ syncNowForUser: mocks.syncNow }));
vi.mock("@027apps/dates/google/store-postgres.js", () => ({
  createPostgresGoogleStore: () => ({
    deleteConnection: mocks.deleteConnection,
    loadConnectionByUser: mocks.loadConnectionByUser,
  }),
}));
vi.mock("@027apps/dates/google/types.js", () => ({
  GoogleConnectionError: class GoogleConnectionError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));

import {
  connectGoogleAction,
  disconnectGoogleAction,
  selectCalendarAction,
  syncNowAction,
} from "./actions";

const USER = { id: "user-1", email: "ana@example.com", displayName: "Ana", role: "user" as const };
const runtime = {
  config: { clientId: "cid", clientSecret: "sec" },
  deps: { store: {}, port: {}, encryption: {}, clientId: "cid", clientSecret: "sec" },
};

async function redirectOf(run: () => Promise<void>): Promise<string> {
  try {
    await run();
  } catch (error) {
    const message = (error as Error).message;
    if (message.startsWith("NEXT_REDIRECT:")) return message.slice("NEXT_REDIRECT:".length);
    throw error;
  }
  throw new Error("expected redirect");
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.hasDatesAccess.mockResolvedValue(true);
  mocks.getInfra.mockResolvedValue({
    settingsDeps: { db: {}, encryption: {} },
    deps: {},
  });
  mocks.requestOrigin.mockResolvedValue("https://family.example.com");
  mocks.resolveGoogleOrigin.mockResolvedValue("https://family.example.com");
  mocks.createGoogleRuntime.mockResolvedValue(runtime);
  mocks.loadConnectionByUser.mockResolvedValue(null);
  mocks.createState.mockResolvedValue("state-token");
  mocks.buildAuthUrl.mockReturnValue("https://accounts.google.com/o/oauth2/v2/auth?state=state-token");
});

describe("Google Calendar PWA actions", () => {
  it("connect redirects to the Google auth URL with a stored state", async () => {
    const url = await redirectOf(() => connectGoogleAction());
    expect(url).toBe("https://accounts.google.com/o/oauth2/v2/auth?state=state-token");
    expect(mocks.createState).toHaveBeenCalledWith({ store: runtime.deps.store }, USER.id);
    expect(mocks.buildAuthUrl).toHaveBeenCalledWith({
      clientId: "cid",
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      state: "state-token",
    });
  });

  it("connect reports a missing configuration instead of building a URL", async () => {
    mocks.createGoogleRuntime.mockResolvedValue(null);
    expect(await redirectOf(() => connectGoogleAction())).toBe(
      "/app/dates/google?google=error&code=not_configured",
    );
  });

  it("refuses when the module grant is missing or the app write is blocked", async () => {
    mocks.hasDatesAccess.mockResolvedValue(false);
    expect(await redirectOf(() => connectGoogleAction())).toBe(
      "/app/dates/google?google=error&code=forbidden",
    );
    mocks.hasDatesAccess.mockResolvedValue(true);
    mocks.appWriteBlock.mockResolvedValue("maintenance");
    expect(await redirectOf(() => connectGoogleAction())).toBe(
      "/app/dates/google?google=error&code=maintenance",
    );
  });

  it("disconnect calls the service and reports success", async () => {
    mocks.disconnect.mockResolvedValue({ disconnected: true });
    expect(await redirectOf(() => disconnectGoogleAction())).toBe(
      "/app/dates/google?google=ok&code=disconnected",
    );
    expect(mocks.disconnect).toHaveBeenCalledWith(runtime.deps, USER.id);
  });

  it("disconnect still removes the local row when OAuth is not configured", async () => {
    mocks.createGoogleRuntime.mockResolvedValue(null);
    expect(await redirectOf(() => disconnectGoogleAction())).toBe(
      "/app/dates/google?google=ok&code=disconnected",
    );
    expect(mocks.deleteConnection).toHaveBeenCalledWith(USER.id);
  });

  it("saves a calendar and maps an invalid calendar to a bounded error", async () => {
    const form = new FormData();
    form.set("calendarId", "cal-1");
    mocks.selectCalendar.mockResolvedValue({});
    expect(await redirectOf(() => selectCalendarAction(form))).toBe(
      "/app/dates/google?google=ok&code=calendar_saved",
    );
    expect(mocks.selectCalendar).toHaveBeenCalledWith(runtime.deps, USER.id, "cal-1");

    const empty = new FormData();
    expect(await redirectOf(() => selectCalendarAction(empty))).toBe(
      "/app/dates/google?google=error&code=invalid_calendar",
    );
  });

  it("sync now reports synced, needs_reauth, busy and error outcomes", async () => {
    mocks.syncNow.mockResolvedValue({ status: "synced", pushed: 1, pulled: 0, deleted: 0 });
    expect(await redirectOf(() => syncNowAction())).toBe(
      "/app/dates/google?google=ok&code=synced",
    );
    mocks.syncNow.mockResolvedValue({ status: "needs_reauth", pushed: 0, pulled: 0, deleted: 0 });
    expect(await redirectOf(() => syncNowAction())).toBe(
      "/app/dates/google?google=error&code=needs_reauth",
    );
    mocks.syncNow.mockResolvedValue({ status: "busy", pushed: 0, pulled: 0, deleted: 0 });
    expect(await redirectOf(() => syncNowAction())).toBe(
      "/app/dates/google?google=error&code=busy",
    );
    mocks.syncNow.mockResolvedValue({
      status: "error",
      pushed: 0,
      pulled: 0,
      deleted: 0,
      lastError: "google_error_500",
    });
    expect(await redirectOf(() => syncNowAction())).toBe(
      "/app/dates/google?google=error&code=sync_failed",
    );
  });
});
