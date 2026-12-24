/**
 * Server glue for Dates ⇄ Google Calendar (owner decision 232, item 241):
 * resolves the instance OAuth client from deployment environment variables
 * first and falls back to the encrypted Core settings catalog (secret
 * decrypted with the settings slot), derives the canonical redirect URI and
 * builds the sync dependencies (Postgres store + real Google HTTP port).
 */

import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  GOOGLE_CLIENT_ID_SETTING,
  GOOGLE_CLIENT_SECRET_SETTING,
  resolveGoogleOAuthConfig,
  type GoogleOAuthConfigResolution,
  type StoredGoogleOAuthSettings,
} from "@027apps/dates/google/config.js";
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

/** Deployment environment shape; names follow `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. */
export type GoogleOAuthEnvironment = Readonly<Record<string, string | undefined>>;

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

async function readStoredGoogleOAuthSettings(
  db: QueryClient,
  encryption: EncryptionKeyPort | null,
): Promise<StoredGoogleOAuthSettings> {
  const { rows } = await db.query(
    `select key, value, value_encrypted from public.settings where key in ($1, $2)`,
    [GOOGLE_CLIENT_ID_SETTING, GOOGLE_CLIENT_SECRET_SETTING],
  );
  return {
    clientId: stringValue(settingRow(rows, GOOGLE_CLIENT_ID_SETTING)?.value).trim(),
    clientSecret: await decryptSettingSecret(
      settingRow(rows, GOOGLE_CLIENT_SECRET_SETTING),
      encryption,
    ),
  };
}

/**
 * Resolves the instance Google OAuth client: the deployment environment pair
 * (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) wins; when absent the stored
 * settings are read and decrypted. A partial environment pair is reported as
 * `partial_env` and never falls back to stored settings. Stored settings are
 * not queried at all when the environment supplies (or partially supplies) the
 * pair.
 */
export async function readGoogleOAuthConfigResolution(
  db: QueryClient,
  encryption: EncryptionKeyPort | null,
  env: GoogleOAuthEnvironment = process.env,
): Promise<GoogleOAuthConfigResolution> {
  const fromEnv = resolveGoogleOAuthConfig({ env, settings: null });
  if (fromEnv.configured || fromEnv.problem === "partial_env") return fromEnv;
  const settings = await readStoredGoogleOAuthSettings(db, encryption);
  return resolveGoogleOAuthConfig({ env, settings });
}

/**
 * Reads the instance Google OAuth client; null when incomplete. Env variables
 * take precedence over the encrypted Core settings.
 */
export async function readGoogleOAuthConfig(
  db: QueryClient,
  encryption: EncryptionKeyPort | null,
  env: GoogleOAuthEnvironment = process.env,
): Promise<GoogleOAuthConfig | null> {
  const resolution = await readGoogleOAuthConfigResolution(db, encryption, env);
  if (!resolution.configured) return null;
  return {
    clientId: resolution.config.clientId,
    clientSecret: resolution.config.clientSecret,
  };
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
  env?: GoogleOAuthEnvironment;
}

export interface GoogleRuntime {
  config: GoogleOAuthConfig;
  deps: GoogleSyncDeps;
}

/** Builds the full sync runtime, or null when the OAuth client is not configured. */
export async function createGoogleRuntime(
  options: GoogleRuntimeOptions,
): Promise<GoogleRuntime | null> {
  const config = await readGoogleOAuthConfig(options.db, options.encryption, options.env);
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

/**
 * Deletes the user's Google sync rows (connection cascades credentials) and
 * single-use OAuth states. DB-only: used inside a lifecycle transaction where a
 * network revocation must not run, and after deactivation as best-effort
 * cleanup (F-01/F-04). The row deletion is the reliable part; revoking at
 * Google is `revokeStoredGoogleToken`'s best-effort concern.
 */
export async function deleteGoogleConnectionRows(
  db: QueryClient,
  userId: string,
): Promise<void> {
  await db.query("delete from module_dates.dates_google_oauth_states where user_id = $1", [userId]);
  await db.query("delete from module_dates.dates_google_connections where user_id = $1", [userId]);
}

/**
 * Deactivation cleanup (best-effort): revoke the refresh token at Google when
 * possible, then delete the local connection, credentials and OAuth states.
 * The tick gate is the real enforcement; this stops the credential lingering.
 */
export async function cleanupGoogleForDeactivatedUser(
  db: QueryClient,
  encryption: EncryptionKeyPort | null,
  userId: string,
): Promise<void> {
  await revokeStoredGoogleToken(createPostgresGoogleStore({ db }), encryption, userId);
  await deleteGoogleConnectionRows(db, userId);
}
