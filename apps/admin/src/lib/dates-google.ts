/**
 * Server glue for Dates ⇄ Google Calendar (owner decision 232): reads the
 * instance OAuth client from the Core settings catalog (secret decrypted with
 * the settings slot), derives the canonical redirect URI and builds the sync
 * dependencies (Postgres store + real Google HTTP port).
 */

import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { createGoogleCalendarClient } from "@027apps/dates/google/client.js";
import { connectionEncryptionSlot } from "@027apps/dates/google/tokens.js";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";
import type { GoogleSyncDeps } from "@027apps/dates/google/sync.js";
import {
  GoogleConnectionError,
  type GoogleCalendarPort,
  type GoogleSyncStore,
} from "@027apps/dates/google/types.js";

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
}

function stringValue(value: unknown): string {
  if (typeof value === "string") return value;
  return "";
}

function settingRow(rows: Record<string, unknown>[], key: string): Record<string, unknown> | undefined {
  return rows.find((row) => String(row.key) === key);
}

async function decryptSettingSecret(
  row: Record<string, unknown> | undefined,
  encryption: EncryptionKeyPort | null,
): Promise<string> {
  const encrypted = row?.value_encrypted;
  if (typeof encrypted !== "string" || encrypted.length === 0 || !encryption) return "";
  return (await encryption.decrypt(encrypted, String(row?.key)))?.trim() ?? "";
}

/** Reads and decrypts the instance Google OAuth client; null when incomplete. */
export async function readGoogleOAuthConfig(
  db: QueryClient,
  encryption: EncryptionKeyPort | null,
): Promise<GoogleOAuthConfig | null> {
  const { rows } = await db.query(
    `select key, value, value_encrypted from public.settings
      where key in ('integrations.google_client_id', 'integrations.google_client_secret')`,
  );
  const clientId = stringValue(settingRow(rows, "integrations.google_client_id")?.value).trim();
  const clientSecret = await decryptSettingSecret(
    settingRow(rows, "integrations.google_client_secret"),
    encryption,
  );
  return clientId.length > 0 && clientSecret.length > 0 ? { clientId, clientSecret } : null;
}

export const GOOGLE_CALLBACK_PATH = "/api/v1/dates/google/callback";

export function googleRedirectUri(origin: string): string {
  return `${origin.replace(/\/+$/, "")}${GOOGLE_CALLBACK_PATH}`;
}

/** `instance.public_url` when configured, otherwise the request origin. */
export async function resolveGoogleOrigin(
  db: QueryClient,
  fallbackOrigin: string,
): Promise<string> {
  const { rows } = await db.query(
    "select value from public.settings where key = 'instance.public_url'",
  );
  const configured = stringValue(rows[0]?.value).trim();
  if (configured.length > 0) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to the request origin when the setting is malformed.
    }
  }
  try {
    return new URL(fallbackOrigin).origin;
  } catch {
    return fallbackOrigin.replace(/\/+$/, "");
  }
}

/** A port that never reaches Google, for local-only cleanup when OAuth is unconfigured. */
export function createOfflineGooglePort(): GoogleCalendarPort {
  const fail = async (): Promise<never> => {
    throw new GoogleConnectionError("not_configured");
  };
  return {
    exchangeCode: fail,
    refreshAccessToken: fail,
    revokeToken: fail,
    userEmail: fail,
    listCalendars: fail,
    listEvents: fail,
    getEvent: fail,
    insertEvent: fail,
    patchEvent: fail,
    deleteEvent: fail,
  };
}

export interface GoogleRuntimeOptions {
  db: QueryClient;
  encryption: EncryptionKeyPort | null;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  fetch?: typeof fetch;
  now?: () => Date;
}

export interface GoogleRuntime {
  config: GoogleOAuthConfig;
  deps: GoogleSyncDeps;
}

/** Builds the full sync runtime, or null when the OAuth client is not configured. */
export async function createGoogleRuntime(
  options: GoogleRuntimeOptions,
): Promise<GoogleRuntime | null> {
  const config = await readGoogleOAuthConfig(options.db, options.encryption);
  if (!config) return null;
  const store = createPostgresGoogleStore({
    db: options.db,
    withTransaction: options.withTransaction,
  });
  const port = createGoogleCalendarClient({
    fetch: options.fetch,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
  });
  return {
    config,
    deps: {
      store,
      encryption: options.encryption,
      port,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      now: options.now,
    },
  };
}


/**
 * Best-effort refresh-token revocation when the OAuth client settings are no
 * longer present: the revoke endpoint only needs the token itself.
 */
export async function revokeStoredGoogleToken(
  store: GoogleSyncStore,
  encryption: EncryptionKeyPort | null,
  userId: string,
): Promise<void> {
  const existing = await store.loadConnectionByUser(userId);
  if (!existing || !encryption) return;
  const refresh = await encryption.decrypt(
    existing.refreshTokenEncrypted,
    connectionEncryptionSlot(userId),
  );
  if (!refresh) return;
  try {
    await createGoogleCalendarClient({ clientId: "", clientSecret: "" }).revokeToken(refresh);
  } catch {
    // Best effort: the local connection is removed regardless.
  }
}
