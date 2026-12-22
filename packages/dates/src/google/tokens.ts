/**
 * Access-token handling for one Google connection (owner decision 232).
 *
 * Tokens are encrypted with the Core encryption port and a per-user slot
 * (`dates_google_connection.<userId>`), never stored or returned in plaintext.
 * A refresh token that cannot be decrypted or that Google rejects marks the
 * connection `needs_reauth` instead of crashing the caller.
 */

import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import {
  GoogleApiError,
  type GoogleCalendarPort,
  type GoogleConnectionRecord,
  type GoogleSyncStore,
} from "./types";

export interface GoogleTokenDeps {
  store: GoogleSyncStore;
  encryption: EncryptionKeyPort | null;
  port: GoogleCalendarPort;
  clientId: string;
  clientSecret: string;
  now?: () => Date;
}

export type AccessTokenResult =
  | { ok: true; accessToken: string; connection: GoogleConnectionRecord }
  | { ok: false; reason: "needs_reauth" };

/** AAD slot binding a connection's ciphertext to its owner. */
export function connectionEncryptionSlot(userId: string): string {
  return `dates_google_connection.${userId}`;
}

function nowOf(deps: { now?: () => Date }): Date {
  return deps.now ? deps.now() : new Date();
}

async function markNeedsReauth(
  deps: GoogleTokenDeps,
  connection: GoogleConnectionRecord,
): Promise<AccessTokenResult> {
  await deps.store.updateConnectionMeta(connection.id, {
    status: "needs_reauth",
    lastError: "reauth_required",
    updatedAt: nowOf(deps).toISOString(),
  });
  return { ok: false, reason: "needs_reauth" };
}

function isInvalidGrant(error: unknown): boolean {
  return (
    error instanceof GoogleApiError &&
    (error.code === "invalid_grant" || error.code === "invalid_client")
  );
}

/**
 * Returns a usable access token, refreshing it with the stored refresh token
 * when missing or close to expiry. `forceRefresh` retries once after a 401.
 */
export async function ensureAccessToken(
  deps: GoogleTokenDeps,
  connection: GoogleConnectionRecord,
  options: { forceRefresh?: boolean } = {},
): Promise<AccessTokenResult> {
  const nowMs = nowOf(deps).getTime();
  const slot = connectionEncryptionSlot(connection.userId);

  if (
    !options.forceRefresh &&
    deps.encryption &&
    connection.accessTokenEncrypted &&
    connection.accessTokenExpiresAt &&
    Date.parse(connection.accessTokenExpiresAt) > nowMs + 60_000
  ) {
    const accessToken = await deps.encryption.decrypt(connection.accessTokenEncrypted, slot);
    if (accessToken) return { ok: true, accessToken, connection };
  }

  if (!deps.encryption) return markNeedsReauth(deps, connection);
  const refreshToken = await deps.encryption.decrypt(connection.refreshTokenEncrypted, slot);
  if (!refreshToken) return markNeedsReauth(deps, connection);

  let tokens;
  try {
    tokens = await deps.port.refreshAccessToken({
      refreshToken,
      clientId: deps.clientId,
      clientSecret: deps.clientSecret,
    });
  } catch (error) {
    if (isInvalidGrant(error)) return markNeedsReauth(deps, connection);
    throw error;
  }

  const accessEncrypted = await deps.encryption.encrypt(tokens.accessToken, slot);
  if (!accessEncrypted) return markNeedsReauth(deps, connection);
  const expiresAt = new Date(nowMs + Math.max(0, tokens.expiresIn) * 1000).toISOString();
  await deps.store.updateCredentials(connection.id, {
    accessTokenEncrypted: accessEncrypted,
    accessTokenExpiresAt: expiresAt,
    updatedAt: new Date(nowMs).toISOString(),
  });
  return {
    ok: true,
    accessToken: tokens.accessToken,
    connection: {
      ...connection,
      accessTokenEncrypted: accessEncrypted,
      accessTokenExpiresAt: expiresAt,
      updatedAt: new Date(nowMs).toISOString(),
    },
  };
}
