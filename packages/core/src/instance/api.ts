/**
 * Instance and health API routes (instance-config spec §7, core-api spec §3):
 * public doors with per-IP rate limiting. `/instance` exposes only public
 * settings plus the derived setup state; `/health` answers 200 ok or 503
 * degraded with a 30 s cache.
 */

import { withDoor } from '../api/door';
import type { Caller, CorsOptions, DoorDeps, JsonValue } from '../api/types';
import { computeHealth, readPublicSettings, type SettingsDeps } from '../settings/service';

export interface InstanceRouteDeps {
  door: DoorDeps;
  auth: (req: Request) => Promise<Caller>;
  settings: SettingsDeps;
  /**
   * Public Supabase coordinates so a native client can sign in against this
   * instance without hardcoding them. Both are public by design (the browser
   * already receives the anon key); `null` when the instance is not configured.
   */
  authConfig?: { supabaseUrl: string; supabaseAnonKey: string } | null;
  /** Deployed Core version (package.json). */
  version: string;
  cors?: CorsOptions;
  rateLimits?: { public?: number; write?: number };
}

/** Required keys once an admin exists (instance-config §7: setup_incomplete). */
const REQUIRED_SETUP_KEYS = [
  'instance.public_url',
  'localization.default_locale',
  'localization.timezone',
  'localization.default_currency',
] as const;

/** True when the instance already has at least one active super_admin. */
export async function hasActiveSuperAdmin(settings: SettingsDeps): Promise<boolean> {
  const { rows } = await settings.db.query(
    "select 1 from public.profiles where role = 'super_admin' and deactivated_at is null limit 1",
  );
  return rows.length > 0;
}

function missingRequired(settingsPublic: Record<string, unknown>): string[] {
  return REQUIRED_SETUP_KEYS.filter((key) => {
    const value = settingsPublic[key];
    return value === null || value === undefined || value === '';
  });
}

/**
 * `setup_incomplete` = an admin exists but the required preferences were never
 * written (`instance.public_url` and the three `localization.*` keys). Derived
 * from the real state, never stored (instance-config spec §7.3).
 */
export function setupIncomplete(settingsPublic: Record<string, unknown>): boolean {
  return missingRequired(settingsPublic).length > 0;
}

export async function isSetupIncomplete(settings: SettingsDeps): Promise<boolean> {
  return setupIncomplete(await readPublicSettings(settings));
}

/** The body of `GET /api/v1/instance`, built once for the route and for MCP. */
export type InstanceStatus = Record<string, JsonValue> & {
  version: string;
  requires_setup: boolean;
  setup_incomplete: boolean;
  /** Omitted by callers that have no native auth coordinates to publish. */
  auth?: { supabase_url: string; supabase_anon_key: string } | null;
  settings_public: Record<string, JsonValue>;
};

/**
 * The instance status the route answers: public settings plus the two derived
 * flags. Exported so the administration catalogue reuses this assembly instead
 * of restating the rules `setupIncomplete` and `hasActiveSuperAdmin` encode.
 * `authConfig` is included only when the caller passes it (even as `null`): a
 * plane with no native clients to serve leaves the field out instead of
 * claiming the instance is unconfigured.
 */
export async function instanceStatus(
  settings: SettingsDeps,
  options: {
    version: string;
    authConfig?: { supabaseUrl: string; supabaseAnonKey: string } | null;
  },
): Promise<InstanceStatus> {
  const [settingsPublic, superAdminExists] = await Promise.all([
    readPublicSettings(settings),
    hasActiveSuperAdmin(settings),
  ]);
  return {
    version: options.version,
    requires_setup: !superAdminExists,
    setup_incomplete: superAdminExists && missingRequired(settingsPublic).length > 0,
    ...(options.authConfig === undefined
      ? {}
      : {
          auth: options.authConfig
            ? {
                supabase_url: options.authConfig.supabaseUrl,
                supabase_anon_key: options.authConfig.supabaseAnonKey,
              }
            : null,
        }),
    settings_public: settingsPublic,
  };
}

/** GET /api/v1/instance — public metadata plus public settings. */
export function instanceRoute(deps: InstanceRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(
      req,
      {
        scopes: [],
        auth: deps.auth,
        cors: deps.cors,
        rateLimit: { identity: 'ip', limit: deps.rateLimits?.public ?? 30 },
      },
      deps.door,
      async () =>
        instanceStatus(deps.settings, {
          version: deps.version,
          authConfig: deps.authConfig ?? null,
        }),
    );
}

/** GET /api/v1/health — 200 ok or 503 degraded, cached 30 s. */
export function healthRoute(deps: InstanceRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(
      req,
      {
        scopes: [],
        auth: deps.auth,
        cors: deps.cors,
        rateLimit: { identity: 'ip', limit: deps.rateLimits?.public ?? 30 },
      },
      deps.door,
      async () => {
        const health = await computeHealth(deps.settings);
        const body =
          health.status === 'degraded'
            ? { status: 'degraded', degradedReasons: health.degradedReasons }
            : { status: 'ok' };
        return new Response(JSON.stringify(body), {
          status: health.status === 'ok' ? 200 : 503,
          headers: { 'cache-control': 'public, max-age=30' },
        });
      },
    );
}
