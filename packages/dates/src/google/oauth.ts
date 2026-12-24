/**
 * Google OAuth 2.0 (authorization code) for the Dates module (owner decision 232).
 *
 * Minimal scopes: `openid email` (account email only), `calendar.events`
 * (read/write events) and `calendar.calendarlist.readonly` (list the user's
 * calendars to pick one). `access_type=offline&prompt=consent` asks for a
 * refresh token. State is a random single-use token stored for 10 minutes and
 * bound to the user; the callback consumes it before exchanging the code.
 */

import { randomBytes, randomUUID } from "node:crypto";
import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import { connectionEncryptionSlot } from "./tokens";
import {
  GoogleApiError,
  type GoogleCalendarPort,
  type GoogleSyncStore,
} from "./types";

export const GOOGLE_OAUTH_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
] as const;

export const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_STATE_TTL_MS = 10 * 60 * 1000;

export function buildGoogleAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  if (!input.clientId.trim()) throw new Error("google client id is required");
  if (!input.redirectUri.trim()) throw new Error("google redirect uri is required");
  if (!input.state.trim()) throw new Error("google oauth state is required");
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_OAUTH_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", input.state);
  return url.toString();
}

export interface GoogleOAuthStateDeps {
  store: GoogleSyncStore;
  now?: () => Date;
}

/** Creates a random, single-use, 10-minute state bound to the user. */
export async function createGoogleOAuthState(
  deps: GoogleOAuthStateDeps,
  userId: string,
): Promise<string> {
  const now = deps.now ? deps.now() : new Date();
  const nowIso = now.toISOString();
  const state = randomBytes(32).toString("base64url");
  await deps.store.pruneOAuthStates(nowIso);
  await deps.store.insertOAuthState({
    state,
    userId,
    expiresAt: new Date(now.getTime() + GOOGLE_STATE_TTL_MS).toISOString(),
    createdAt: nowIso,
  });
  return state;
}

export interface GoogleOAuthCallbackDeps {
  store: GoogleSyncStore;
  encryption: EncryptionKeyPort | null;
  port: GoogleCalendarPort;
  clientId: string;
  clientSecret: string;
  now?: () => Date;
  /**
   * Re-checks the user's authorization right before the code is exchanged. The
   * single-use state may predate a deactivation or a grant revocation, so the
   * callback must not accept a user that can no longer sync (F-01). Throwing
   * turns the callback into `not_authorized`.
   */
  assertUserCanSync?: (userId: string) => Promise<void>;
}

export type GoogleOAuthCallbackResult =
  | {
      ok: true;
      userId: string;
      connectionId: string;
      email: string | null;
      calendarId: string;
    }
  | {
      ok: false;
      code:
        | "invalid_state"
        | "missing_code"
        | "exchange_failed"
        | "missing_refresh_token"
        | "encryption_unavailable"
        | "not_authorized";
    };

function nowOf(deps: { now?: () => Date }): Date {
  return deps.now ? deps.now() : new Date();
}

function sanitizeEmail(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 320 || !trimmed.includes("@")) return null;
  return trimmed;
}

/** Verifies state, exchanges the code and stores encrypted tokens. */
export async function completeGoogleOAuthCallback(
  deps: GoogleOAuthCallbackDeps,
  input: { state: string | null; code: string | null; redirectUri: string },
): Promise<GoogleOAuthCallbackResult> {
  const now = nowOf(deps);
  const nowIso = now.toISOString();
  if (!input.state) return { ok: false, code: "invalid_state" };
  const consumed = await deps.store.consumeOAuthState(input.state, nowIso);
  if (!consumed) return { ok: false, code: "invalid_state" };
  if (!input.code || input.code.trim().length === 0) return { ok: false, code: "missing_code" };
  const userId = consumed.userId;

  // The state is single-use but may predate a lifecycle change: re-check that
  // the user may still sync before exchanging the code (F-01).
  if (deps.assertUserCanSync) {
    try {
      await deps.assertUserCanSync(userId);
    } catch {
      return { ok: false, code: "not_authorized" };
    }
  }

  if (!deps.encryption) return { ok: false, code: "encryption_unavailable" };
  const slot = connectionEncryptionSlot(userId);
  const existing = await deps.store.loadConnectionByUser(userId);

  let tokens;
  try {
    tokens = await deps.port.exchangeCode({
      code: input.code,
      redirectUri: input.redirectUri,
      clientId: deps.clientId,
      clientSecret: deps.clientSecret,
    });
  } catch (error) {
    if (error instanceof GoogleApiError) return { ok: false, code: "exchange_failed" };
    return { ok: false, code: "exchange_failed" };
  }

  let refreshTokenPlain = tokens.refreshToken ?? null;
  if (!refreshTokenPlain && existing && deps.encryption) {
    refreshTokenPlain = await deps.encryption.decrypt(existing.refreshTokenEncrypted, slot);
  }
  if (!refreshTokenPlain) return { ok: false, code: "missing_refresh_token" };

  const refreshTokenEncrypted = await deps.encryption.encrypt(refreshTokenPlain, slot);
  const accessTokenEncrypted = await deps.encryption.encrypt(tokens.accessToken, slot);
  if (!refreshTokenEncrypted || !accessTokenEncrypted) {
    return { ok: false, code: "encryption_unavailable" };
  }
  let email: string | null = null;
  try {
    email = sanitizeEmail(await deps.port.userEmail(tokens.accessToken));
  } catch {
    email = null;
  }
  const expiresAt = new Date(now.getTime() + Math.max(0, tokens.expiresIn) * 1000).toISOString();
  const connectionId = existing?.id ?? randomUUID();
  const calendarId = existing?.calendarId ?? "primary";
  const calendarSummary = existing?.calendarSummary ?? null;
  await deps.store.saveConnection({
    connectionId,
    userId,
    googleAccountEmail: email,
    calendarId,
    calendarSummary,
    refreshTokenEncrypted,
    accessTokenEncrypted,
    accessTokenExpiresAt: expiresAt,
    now: nowIso,
  });
  return { ok: true, userId, connectionId, email, calendarId };
}
