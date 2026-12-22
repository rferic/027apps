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
  createOfflineGooglePort: vi.fn(() => ({ offline: true })),
  createPostgresGoogleStore: vi.fn(() => ({ store: true })),
  runInTransaction: vi.fn(),
  selectGoogleEvent: vi.fn(),
  unselectGoogleEvent: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/app/dates", () => ({ hasDatesAccess: mocks.hasDatesAccess }));
vi.mock("@/lib/api/door", () => ({
  getInfra: mocks.getInfra,
  runInTransaction: mocks.runInTransaction,
}));
vi.mock("@/lib/dates-google", () => ({
  createGoogleRuntime: mocks.createGoogleRuntime,
  createOfflineGooglePort: mocks.createOfflineGooglePort,
}));
vi.mock("@027apps/dates/google/store-postgres.js", () => ({
  createPostgresGoogleStore: mocks.createPostgresGoogleStore,
}));
vi.mock("@027apps/dates/google/selection.js", () => ({
  selectGoogleEvent: mocks.selectGoogleEvent,
  unselectGoogleEvent: mocks.unselectGoogleEvent,
}));
vi.mock("@027apps/dates/google/types.js", () => ({
  GoogleConnectionError: class GoogleConnectionError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
}));

import {
  syncGoogleEventAction,
  unselectGoogleEventAction,
} from "./google-actions";

const USER = { id: "user-1", email: "ana@example.com", displayName: "Ana", role: "user" as const };
const EVENT_ID = "10000000-0000-4000-8000-000000000001";
const runtime = {
  config: { clientId: "cid", clientSecret: "sec" },
  deps: { store: {}, port: {}, encryption: {}, clientId: "cid", clientSecret: "sec" },
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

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
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.hasDatesAccess.mockResolvedValue(true);
  mocks.getInfra.mockResolvedValue({
    settingsDeps: { db: {}, encryption: {} },
  });
  mocks.createGoogleRuntime.mockResolvedValue(runtime);
  mocks.createOfflineGooglePort.mockReturnValue({ offline: true });
  mocks.createPostgresGoogleStore.mockReturnValue({ store: true });
  mocks.selectGoogleEvent.mockResolvedValue({ selected: true });
  mocks.unselectGoogleEvent.mockResolvedValue({ selected: false });
});

describe("Google event PWA actions", () => {
  it("syncs the event with the chosen calendar and reports success", async () => {
    const url = await redirectOf(() =>
      syncGoogleEventAction(form({ event: EVENT_ID, calendarId: "family-1" })),
    );
    expect(url).toBe(`/app/dates/${EVENT_ID}?google=ok&code=google_synced`);
    expect(mocks.selectGoogleEvent).toHaveBeenCalledWith(
      runtime.deps,
      USER.id,
      EVENT_ID,
      "family-1",
    );
  });

  it("uses the default calendar when no calendar is submitted", async () => {
    const url = await redirectOf(() =>
      syncGoogleEventAction(form({ event: EVENT_ID, calendarId: "" })),
    );
    expect(url).toBe(`/app/dates/${EVENT_ID}?google=ok&code=google_synced`);
    expect(mocks.selectGoogleEvent).toHaveBeenCalledWith(
      runtime.deps,
      USER.id,
      EVENT_ID,
      undefined,
    );
  });

  it("unselects and reports success", async () => {
    const url = await redirectOf(() =>
      unselectGoogleEventAction(form({ event: EVENT_ID })),
    );
    expect(url).toBe(`/app/dates/${EVENT_ID}?google=ok&code=google_unselected`);
    expect(mocks.unselectGoogleEvent).toHaveBeenCalledWith(
      runtime.deps,
      USER.id,
      EVENT_ID,
    );
  });

  it("unselects locally even when OAuth is not configured", async () => {
    mocks.createGoogleRuntime.mockResolvedValue(null);
    const url = await redirectOf(() =>
      unselectGoogleEventAction(form({ event: EVENT_ID })),
    );
    expect(url).toBe(`/app/dates/${EVENT_ID}?google=ok&code=google_unselected`);
    expect(mocks.unselectGoogleEvent).toHaveBeenCalledWith(
      {
        store: { store: true },
        encryption: {},
        port: { offline: true },
        clientId: "",
        clientSecret: "",
      },
      USER.id,
      EVENT_ID,
    );
  });

  it("maps domain and service failures to bounded codes in the URL", async () => {
    const { GoogleConnectionError } = await import("@027apps/dates/google/types.js");
    mocks.selectGoogleEvent.mockRejectedValueOnce(new GoogleConnectionError("invalid_calendar"));
    expect(
      await redirectOf(() => syncGoogleEventAction(form({ event: EVENT_ID }))),
    ).toBe(`/app/dates/${EVENT_ID}?google=error&code=invalid_calendar`);

    mocks.selectGoogleEvent.mockRejectedValueOnce(new Error("boom"));
    expect(
      await redirectOf(() => syncGoogleEventAction(form({ event: EVENT_ID }))),
    ).toBe(`/app/dates/${EVENT_ID}?google=error&code=failed`);

    mocks.createGoogleRuntime.mockResolvedValueOnce(null);
    expect(
      await redirectOf(() => syncGoogleEventAction(form({ event: EVENT_ID }))),
    ).toBe(`/app/dates/${EVENT_ID}?google=error&code=not_configured`);

    mocks.hasDatesAccess.mockResolvedValueOnce(false);
    expect(
      await redirectOf(() => syncGoogleEventAction(form({ event: EVENT_ID }))),
    ).toBe(`/app/dates/${EVENT_ID}?google=error&code=forbidden`);

    mocks.appWriteBlock.mockResolvedValueOnce("maintenance");
    expect(
      await redirectOf(() => unselectGoogleEventAction(form({ event: EVENT_ID }))),
    ).toBe(`/app/dates/${EVENT_ID}?google=error&code=maintenance`);
  });

  it("rejects a malformed event id without calling the service", async () => {
    expect(
      await redirectOf(() => syncGoogleEventAction(form({ event: "not-a-uuid" }))),
    ).toBe("/app/dates?google=error&code=not_found");
    expect(
      await redirectOf(() => unselectGoogleEventAction(form({}))),
    ).toBe("/app/dates?google=error&code=not_found");
    expect(mocks.selectGoogleEvent).not.toHaveBeenCalled();
    expect(mocks.unselectGoogleEvent).not.toHaveBeenCalled();
  });
});
