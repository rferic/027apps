import { describe, expect, it } from "vitest";
import { connectionEncryptionSlot } from "./tokens";
import {
  buildGoogleAuthUrl,
  completeGoogleOAuthCallback,
  createGoogleOAuthState,
  GOOGLE_OAUTH_SCOPES,
} from "./oauth";
import { FakeGooglePort, MemoryGoogleStore, testEncryption } from "./test-helpers";
import type { GoogleConnectionView } from "./types";

const USER = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-22T10:00:00.000Z");

describe("Google OAuth", () => {
  it("builds the auth URL with minimal scopes, offline access and forced consent", () => {
    const url = new URL(
      buildGoogleAuthUrl({
        clientId: "client-123",
        redirectUri: "https://family.example.com/api/v1/dates/google/callback",
        state: "state-abc",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://family.example.com/api/v1/dates/google/callback",
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe(GOOGLE_OAUTH_SCOPES.join(" "));
    expect(url.searchParams.get("scope")).toContain("calendar.events");
    expect(url.searchParams.get("scope")).toContain("calendar.calendarlist.readonly");
    expect(url.searchParams.get("scope")).not.toMatch(/(^| )https:\/\/www\.googleapis\.com\/auth\/calendar( |$)/);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("state")).toBe("state-abc");
  });

  it("creates a single-use state bound to the user that expires after 10 minutes", async () => {
    const store = new MemoryGoogleStore();
    const state = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    expect(state.length).toBeGreaterThanOrEqual(32);
    expect(await store.consumeOAuthState(state, NOW.toISOString())).toEqual({ userId: USER });
    expect(await store.consumeOAuthState(state, NOW.toISOString())).toBeNull();

    const second = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    const expired = new Date(NOW.getTime() + 10 * 60 * 1000 + 1).toISOString();
    expect(await store.consumeOAuthState(second, expired)).toBeNull();
  });

  it("exchanges the code, stores encrypted tokens and never exposes them", async () => {
    const store = new MemoryGoogleStore();
    const port = new FakeGooglePort();
    const encryption = testEncryption();
    const state = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    const result = await completeGoogleOAuthCallback(
      {
        store,
        encryption,
        port,
        clientId: "client-123",
        clientSecret: "secret-456",
        now: () => NOW,
      },
      {
        state,
        code: "code-1",
        redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      },
    );
    expect(result).toMatchObject({ ok: true, userId: USER, email: "ana@example.com", calendarId: "primary" });
    expect(port.exchangeInput).toEqual({
      code: "code-1",
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      clientId: "client-123",
      clientSecret: "secret-456",
    });
    const connection = await store.loadConnectionByUser(USER);
    expect(connection).not.toBeNull();
    expect(connection!.refreshTokenEncrypted).not.toContain("refresh-token-1");
    expect(connection!.accessTokenEncrypted).not.toContain("access-token-1");
    const slot = connectionEncryptionSlot(USER);
    expect(await encryption.decrypt(connection!.refreshTokenEncrypted, slot)).toBe("refresh-token-1");
    expect(await encryption.decrypt(connection!.accessTokenEncrypted!, slot)).toBe("access-token-1");
    const view: GoogleConnectionView = {
      googleAccountEmail: connection!.googleAccountEmail,
      calendarId: connection!.calendarId,
      calendarSummary: connection!.calendarSummary,
      status: connection!.status,
      lastSyncAt: connection!.lastSyncAt,
      lastError: connection!.lastError,
    };
    expect(JSON.stringify(view)).not.toContain("token");
  });

  it("refuses the callback when the re-check says the user may no longer sync", async () => {
    const store = new MemoryGoogleStore();
    const port = new FakeGooglePort();
    const encryption = testEncryption();
    const state = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    const result = await completeGoogleOAuthCallback(
      {
        store,
        encryption,
        port,
        clientId: "client-123",
        clientSecret: "secret-456",
        now: () => NOW,
        assertUserCanSync: async () => {
          throw new Error("deactivated");
        },
      },
      {
        state,
        code: "code-1",
        redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      },
    );
    expect(result).toEqual({ ok: false, code: "not_authorized" });
    // The code was never exchanged and no connection was stored.
    expect(port.exchangeInput).toBeNull();
    expect(await store.loadConnectionByUser(USER)).toBeNull();
  });

  it("exchanges the code when the re-check passes", async () => {
    const store = new MemoryGoogleStore();
    const port = new FakeGooglePort();
    const encryption = testEncryption();
    const state = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    const result = await completeGoogleOAuthCallback(
      {
        store,
        encryption,
        port,
        clientId: "client-123",
        clientSecret: "secret-456",
        now: () => NOW,
        assertUserCanSync: async () => undefined,
      },
      {
        state,
        code: "code-1",
        redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      },
    );
    expect(result).toMatchObject({ ok: true, userId: USER });
  });

  it("keeps the chosen calendar and connection id when reconnecting", async () => {
    const store = new MemoryGoogleStore();
    const port = new FakeGooglePort();
    const encryption = testEncryption();
    const firstState = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    const first = await completeGoogleOAuthCallback(
      { store, encryption, port, clientId: "c", clientSecret: "s", now: () => NOW },
      { state: firstState, code: "code-1", redirectUri: "https://x.test/cb" },
    );
    expect(first.ok).toBe(true);
    const created = await store.loadConnectionByUser(USER);
    await store.updateConnectionMeta(created!.id, {
      calendarId: "family@group.calendar.google.com",
      calendarSummary: "Family",
      updatedAt: NOW.toISOString(),
    });
    await store.updateCredentials(created!.id, { syncToken: "sync-old", updatedAt: NOW.toISOString() });

    const secondState = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    port.exchangeResult = {
      accessToken: "access-token-2",
      expiresIn: 3600,
      refreshToken: "refresh-token-2",
    };
    const second = await completeGoogleOAuthCallback(
      { store, encryption, port, clientId: "c", clientSecret: "s", now: () => NOW },
      { state: secondState, code: "code-2", redirectUri: "https://x.test/cb" },
    );
    expect(second).toMatchObject({ ok: true, calendarId: "family@group.calendar.google.com" });
    const reconnected = await store.loadConnectionByUser(USER);
    expect(reconnected!.id).toBe(created!.id);
    expect(reconnected!.calendarId).toBe("family@group.calendar.google.com");
    expect(reconnected!.syncToken).toBeNull();
    expect(await encryption.decrypt(reconnected!.refreshTokenEncrypted, connectionEncryptionSlot(USER))).toBe(
      "refresh-token-2",
    );
  });

  it("rejects invalid/expired state, exchange failures and missing refresh tokens", async () => {
    const store = new MemoryGoogleStore();
    const port = new FakeGooglePort();
    const encryption = testEncryption();
    const deps = { store, encryption, port, clientId: "c", clientSecret: "s", now: () => NOW };

    expect(
      await completeGoogleOAuthCallback(deps, { state: "nope", code: "c", redirectUri: "https://x.test/cb" }),
    ).toEqual({ ok: false, code: "invalid_state" });

    const state = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    expect(
      await completeGoogleOAuthCallback(deps, { state, code: null, redirectUri: "https://x.test/cb" }),
    ).toEqual({ ok: false, code: "missing_code" });

    const state2 = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    port.exchangeError = new Error("boom");
    expect(
      await completeGoogleOAuthCallback(deps, { state: state2, code: "c", redirectUri: "https://x.test/cb" }),
    ).toEqual({ ok: false, code: "exchange_failed" });

    const state3 = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    port.exchangeError = null;
    port.exchangeResult = { accessToken: "a", expiresIn: 3600, refreshToken: null };
    expect(
      await completeGoogleOAuthCallback(deps, { state: state3, code: "c", redirectUri: "https://x.test/cb" }),
    ).toEqual({ ok: false, code: "missing_refresh_token" });
    expect(await store.loadConnectionByUser(USER)).toBeNull();

    const state4 = await createGoogleOAuthState({ store, now: () => NOW }, USER);
    expect(
      await completeGoogleOAuthCallback(
        { ...deps, encryption: null },
        { state: state4, code: "c", redirectUri: "https://x.test/cb" },
      ),
    ).toEqual({ ok: false, code: "encryption_unavailable" });
  });
});
