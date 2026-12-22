/**
 * Google Calendar OAuth client resolution (owner request item 241).
 *
 * Managed deployments configure one Google OAuth web client per environment
 * through the deployment environment variables (`GOOGLE_CLIENT_ID` /
 * `GOOGLE_CLIENT_SECRET`). Self-hosted instances may keep the encrypted Core
 * settings (`integrations.google_client_id` /
 * `integrations.google_client_secret`) as a fallback.
 *
 * Precedence and safety rules:
 * - The environment pair wins whenever either variable is non-empty. A partial
 *   environment pair is never treated as configured (and never falls back to
 *   settings silently): the deployment is misconfigured and must be reported.
 * - With no environment pair, complete stored settings configure the client;
 *   partial stored settings are likewise not configured.
 * - Diagnostics name the missing variable/setting keys only; credential values
 *   are never echoed in the resolution result.
 */

export const GOOGLE_CLIENT_ID_ENV = "GOOGLE_CLIENT_ID";
export const GOOGLE_CLIENT_SECRET_ENV = "GOOGLE_CLIENT_SECRET";

export const GOOGLE_CLIENT_ID_SETTING = "integrations.google_client_id";
export const GOOGLE_CLIENT_SECRET_SETTING = "integrations.google_client_secret";

export type GoogleOAuthConfigSource = "env" | "settings";

export interface GoogleOAuthClientConfig {
  clientId: string;
  clientSecret: string;
  source: GoogleOAuthConfigSource;
}

export type GoogleOAuthConfigProblem = "missing" | "partial_env" | "partial_settings";

export type GoogleOAuthConfigResolution =
  | { configured: true; config: GoogleOAuthClientConfig }
  | {
      configured: false;
      problem: GoogleOAuthConfigProblem;
      /** Names of the absent environment variables or setting keys (never values). */
      missing: string[];
    };

export interface StoredGoogleOAuthSettings {
  clientId?: string | null;
  clientSecret?: string | null;
}

export interface ResolveGoogleOAuthConfigInput {
  env: Readonly<Record<string, string | undefined>>;
  settings?: StoredGoogleOAuthSettings | null;
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Resolves the OAuth client from env first, then stored settings. */
export function resolveGoogleOAuthConfig(
  input: ResolveGoogleOAuthConfigInput,
): GoogleOAuthConfigResolution {
  const envClientId = clean(input.env[GOOGLE_CLIENT_ID_ENV]);
  const envClientSecret = clean(input.env[GOOGLE_CLIENT_SECRET_ENV]);
  if (envClientId || envClientSecret) {
    if (envClientId && envClientSecret) {
      return {
        configured: true,
        config: {
          clientId: envClientId,
          clientSecret: envClientSecret,
          source: "env",
        },
      };
    }
    return {
      configured: false,
      problem: "partial_env",
      missing: [
        ...(envClientId ? [] : [GOOGLE_CLIENT_ID_ENV]),
        ...(envClientSecret ? [] : [GOOGLE_CLIENT_SECRET_ENV]),
      ],
    };
  }

  const settingsClientId = clean(input.settings?.clientId);
  const settingsClientSecret = clean(input.settings?.clientSecret);
  if (settingsClientId || settingsClientSecret) {
    if (settingsClientId && settingsClientSecret) {
      return {
        configured: true,
        config: {
          clientId: settingsClientId,
          clientSecret: settingsClientSecret,
          source: "settings",
        },
      };
    }
    return {
      configured: false,
      problem: "partial_settings",
      missing: [
        ...(settingsClientId ? [] : [GOOGLE_CLIENT_ID_SETTING]),
        ...(settingsClientSecret ? [] : [GOOGLE_CLIENT_SECRET_SETTING]),
      ],
    };
  }

  return { configured: false, problem: "missing", missing: [] };
}
