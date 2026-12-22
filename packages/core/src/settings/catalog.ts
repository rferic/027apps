/**
 * Instance settings catalog: the canonical keys (instance-config spec §4).
 *
 * The catalog is the single source of truth for metadata (label, help, type,
 * secret/public, mcp_access, sort) and validation schemas. The database is
 * seeded from it by migration `0002_settings.sql` and later additions (0044
 * for backups); a drift between catalog and seed fails the db-tests sync check.
 * API writes never change metadata: the PATCH body carries only `value`.
 */

import { z } from 'zod';

export type SettingType =
  | 'string'
  | 'boolean'
  | 'int'
  | 'url'
  | 'locale'
  | 'currency'
  | 'locales'
  | 'json'
  | 'enum'
  | 'array';

export const SUPPORTED_LOCALES = ['en', 'es', 'ca', 'it', 'fr', 'de', 'pt', 'gl', 'eu'] as const;

export interface SettingCategoryMeta {
  categoryKey: string;
  label: string;
  help: string;
  icon: string;
  sortOrder: number;
}

export interface SettingMeta {
  /** Canonical key: `<category_key>.<name>`, e.g. "instance.name". */
  key: string;
  category: string;
  type: SettingType;
  label: string;
  help: string;
  isSecret: boolean;
  isPublic: boolean;
  mcpAccess: 'none' | 'read' | 'write';
  sortOrder: number;
  /** `security.*` and public_url/cors_allowlist require the super_admin. */
  superAdminOnly: boolean;
  /** `security.jwt_expiry` is read-only: Supabase owns the value. */
  readOnly: boolean;
  schema: z.ZodType;
  /** Cross-key coherence, validated with the full settings map on write. */
  validateCoherence?: (all: Record<string, unknown>) => void;
}

const localeSchema = z.enum(SUPPORTED_LOCALES);
const enabledLocalesSchema = z
  .array(localeSchema)
  .min(1)
  .refine((locales) => locales.includes('en'), { message: 'en is mandatory' })
  .refine((locales) => new Set(locales).size === locales.length, { message: 'duplicated locales' });

const ianaTimezoneSchema = z.string().refine(
  // `supportedValuesOf` omits UTC, which is still a valid IANA zone and the
  // catalog default; without this the default could never be written back.
  (tz) => tz === 'UTC' || Intl.supportedValuesOf('timeZone').includes(tz),
  { message: 'not a valid IANA timezone' },
);

/**
 * Helper: checks if a hostname is a local/private IP or .local/.test domain.
 * Returns true for:
 * - localhost, *.localhost, *.local, *.test (but not starting/containing ".." or ".")
 * - 127.0.0.1, ::1 (IPv6 loopback)
 * - 10.x.x.x, 172.16.x.x-172.31.x.x, 192.168.x.x private ranges
 * Rejects: hostnames starting with `.` or containing `..`.
 */
function isLocalHostname(hostname: string): boolean {
  // Reject hostnames starting with `.` or containing `..` (label must not be empty)
  if (hostname.startsWith('.') || hostname.includes('..')) return false;

  // localhost or *.localhost or *.local or *.test
  if (hostname === 'localhost') return true;
  if (hostname.endsWith('.localhost')) return true;
  if (hostname.endsWith('.local')) return true;
  if (hostname.endsWith('.test')) return true;

  // IPv6 loopback [::1]
  if (hostname === '[::1]') return true;

  // Parse as IPv4 or validate each octet is 0-255
  // Reject non-canonical notations (0x7f.0.0.1, 010.0.0.1, integer IPs, etc.)
  const parts = hostname.split('.');
  if (parts.length === 4) {
    // All parts must be decimal integers only (no hex, no leading zeros except "0")
    const isValidDecimal = parts.every(
      (p) => /^\d+$/.test(p) && (p === '0' || !p.startsWith('0')),
    );
    if (!isValidDecimal) return false;

    const octets = parts.map((p) => Number(p));
    if (octets.every((n) => !Number.isNaN(n) && Number.isInteger(n) && n >= 0 && n <= 255)) {
      // 127.x.x.x (loopback)
      if (octets[0] === 127) return true;
      // 10.x.x.x
      if (octets[0] === 10) return true;
      // 172.16.x.x - 172.31.x.x
      if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
      // 192.168.x.x
      if (octets[0] === 192 && octets[1] === 168) return true;
    }
  }

  return false;
}

// Note: We compare the canonical form of the input (with explicit default port stripped)
// against url.origin to reject trailing slashes, paths, query strings, and userinfo.
// Explicit default ports (443 for https, 80 for http) are allowed and stripped before comparison.
const publicUrlSchema = z
  .string()
  .refine(
    (input) => {
      let url: URL;
      try {
        url = new URL(input);
      } catch {
        return false;
      }

      // Must be http or https only
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return false;
      }

      // For http: scheme, hostname must be local
      if (url.protocol === 'http:' && !isLocalHostname(url.hostname)) {
        return false;
      }

      // Check if input explicitly includes a default port
      // url.port is empty when it's the default, so we check the original input
      // We use regex to detect if :443 or :80 appears before any path/query
      const hasExplicitDefaultPort =
        (url.protocol === 'https:' && input.includes(':443/')) ||
        (url.protocol === 'https:' && input.endsWith(':443')) ||
        (url.protocol === 'http:' && input.includes(':80/')) ||
        (url.protocol === 'http:' && input.endsWith(':80'));

      // Build canonical form by removing explicit default port if present
      const inputWithoutDefaultPort = hasExplicitDefaultPort
        ? url.protocol === 'https:'
          ? input.replace(/:443$/, '')
          : input.replace(/:80$/, '')
        : input;

      // Must be origin-only: no path, query, or userinfo
      return inputWithoutDefaultPort === url.origin;
    },
    { message: 'must be an https origin, or http for local hosts, without trailing slash' },
  );

// Origin only: scheme, a non-empty host (single label allowed, so
// `http://localhost:3003` is valid), optional port, IPv6 brackets. No path,
// query, fragment, wildcard, whitespace or trailing slash.
const corsOriginSchema = z
  .string()
  .max(300)
  .regex(
    /^https?:\/\/[^/?#*\s]+$/,
    'must be an origin like https://host[:port], no paths, no wildcard',
  );

const corsAllowlistSchema = z.array(corsOriginSchema).max(20);

const fcmServiceAccountSchema = z
  .object({
    type: z.literal('service_account'),
    project_id: z.string().min(1),
    private_key: z.string().refine((k) => k.includes('-----BEGIN PRIVATE KEY-----'), {
      message: 'must be a PEM private key',
    }),
    client_email: z.string().min(1),
    token_uri: z.string().min(1),
    client_id: z.string().min(1),
  })
  .loose();

const intInRange = (min: number, max: number) => z.number().int().min(min).max(max);

/**
 * `[{level, quota}]`, contiguous from 1: the panel assigns profiles 1..20.
 * Exported so the live quota read parses a stored value with the same rules the
 * write path enforced (`invitations/quota.ts`).
 */
export const invitationLevelsSchema = z
  .array(
    z.object({
      level: z.number().int().min(1).max(20),
      quota: z.number().int().min(0).max(100),
    }).strict(),
  )
  .max(20)
  .refine(
    (rows) => rows.every((row, index) => row.level === index + 1),
    'levels must be contiguous from 1',
  );

export const SETTINGS_CATEGORIES: SettingCategoryMeta[] = [
  { categoryKey: 'instance', label: 'Instance', help: 'Instance identity and public links.', icon: 'server', sortOrder: 10 },
  { categoryKey: 'localization', label: 'Localization', help: 'Languages, timezone and currency.', icon: 'globe', sortOrder: 20 },
  { categoryKey: 'security', label: 'Security', help: 'JWT, CORS and other security-relevant values.', icon: 'shield', sortOrder: 30 },
  { categoryKey: 'notifications', label: 'Notifications', help: 'Push notification provider (FCM).', icon: 'bell', sortOrder: 40 },
  { categoryKey: 'rate_limit', label: 'Rate limits', help: 'Per-identity request limits (per minute).', icon: 'gauge', sortOrder: 50 },
  { categoryKey: 'invitations', label: 'Invitations', help: 'Who can join and how many people each member may bring.', icon: 'users', sortOrder: 60 },
  { categoryKey: 'backups', label: 'Backups', help: 'Scheduled logical backups and their retention.', icon: 'server', sortOrder: 70 },
  { categoryKey: 'integrations', label: 'Integrations', help: 'External services such as Google Calendar.', icon: 'link', sortOrder: 80 },
];

/** FCM keys that must be present when `notifications.push.provider = fcm`. */
const FCM_REQUIRED_KEYS = [
  'notifications.push.fcm_project_id',
  'notifications.push.fcm_app_id',
  'notifications.push.fcm_api_key',
  'notifications.push.fcm_sender_id',
  'notifications.push.fcm_service_account',
] as const;

export const SETTINGS_CATALOG: SettingMeta[] = [
  {
    key: 'instance.name', category: 'instance', type: 'string',
    label: 'Instance name', help: 'Public name of this 027Apps instance.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 10,
    superAdminOnly: false, readOnly: false,
    schema: z.string().min(1).max(80),
  },
  {
    key: 'instance.public_url', category: 'instance', type: 'url',
    label: 'Public URL', help: 'https origin used for invitation links and deep links.',
    isSecret: false, isPublic: true, mcpAccess: 'none', sortOrder: 20,
    superAdminOnly: true, readOnly: false,
    schema: publicUrlSchema,
  },
  {
    key: 'demo.enabled', category: 'instance', type: 'boolean',
    label: 'Demo data', help: 'Allow installing sample members, categories and module data. Refused in production unless ALLOW_DEMO_DATA=true.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 30,
    superAdminOnly: false, readOnly: false,
    schema: z.boolean(),
  },
  {
    key: 'instance.maintenance_mode', category: 'instance', type: 'boolean',
    label: 'Maintenance mode', help: 'Blocks writes with 503 while a restore or a destructive migration runs.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 40,
    superAdminOnly: true, readOnly: false,
    schema: z.boolean(),
  },
  {
    key: 'localization.default_locale', category: 'localization', type: 'locale',
    label: 'Default locale', help: 'Locale for users without a preference.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 10,
    superAdminOnly: false, readOnly: false,
    schema: localeSchema,
    validateCoherence(all) {
      const enabled = all['localization.enabled_locales'] as string[] | undefined;
      if (Array.isArray(enabled) && !enabled.includes(all['localization.default_locale'] as string)) {
        throw new Error('default_locale must be in enabled_locales');
      }
    },
  },
  {
    key: 'localization.timezone', category: 'localization', type: 'string',
    label: 'Timezone', help: 'IANA timezone for dates shown by the instance.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 20,
    superAdminOnly: false, readOnly: false,
    schema: ianaTimezoneSchema,
  },
  {
    key: 'localization.default_currency', category: 'localization', type: 'currency',
    label: 'Default currency', help: 'ISO 4217 code, must exist and be enabled.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 30,
    superAdminOnly: false, readOnly: false,
    schema: z.string().regex(/^[A-Z]{3}$/, 'must be an ISO 4217 code'),
    // Currency coherence (enabled + exists) is checked by the settings service
    // against the currencies table — not by this catalog function.
  },
  {
    key: 'localization.enabled_locales', category: 'localization', type: 'locales',
    label: 'Enabled locales', help: 'Subset of the 9 supported locales; en cannot be removed.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 40,
    superAdminOnly: false, readOnly: false,
    schema: enabledLocalesSchema,
  },
  {
    key: 'security.jwt_expiry', category: 'security', type: 'int',
    label: 'JWT expiry (s)', help: 'Supabase access token lifetime, reflected (read-only).',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 10,
    superAdminOnly: true, readOnly: true,
    schema: intInRange(60, 3600),
  },
  {
    key: 'security.cors_allowlist', category: 'security', type: 'array',
    label: 'CORS allowlist', help: 'Origins allowed by the API door (max 20, no wildcard, no paths).',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 20,
    superAdminOnly: true, readOnly: false,
    schema: corsAllowlistSchema,
  },
  {
    key: 'notifications.push.provider', category: 'notifications', type: 'enum',
    label: 'Push provider', help: 'fcm or none.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 10,
    superAdminOnly: false, readOnly: false,
    schema: z.enum(['fcm', 'none']),
    validateCoherence(all) {
      if (all['notifications.push.provider'] !== 'fcm') return;
      const missing = FCM_REQUIRED_KEYS.filter((key) => {
        const meta = getSettingMeta(key);
        if (meta?.isSecret) return !all[key]; // secret: "configured" is truthy when set
        return all[key] === undefined || all[key] === null;
      });
      if (missing.length > 0) {
        throw new Error(`provider=fcm requires all FCM keys (${missing.join(', ')})`);
      }
    },
  },
  {
    key: 'notifications.push.fcm_project_id', category: 'notifications', type: 'string',
    label: 'FCM project id', help: 'Firebase project id.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 20,
    superAdminOnly: false, readOnly: false,
    schema: z.string().min(1).max(128),
    validateCoherence(all) {
      const sa = all['notifications.push.fcm_service_account'];
      // Already-configured secrets reach coherence as the "configured" sentinel,
      // not as JSON: the cross-key check only runs when the plaintext is in hand
      // (i.e. when the service account itself is being written).
      if (typeof sa !== 'string') return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(sa);
      } catch {
        return;
      }
      const account = fcmServiceAccountSchema.safeParse(parsed);
      if (account.success && account.data.project_id !== all['notifications.push.fcm_project_id']) {
        throw new Error('fcm_service_account project_id must match fcm_project_id');
      }
    },
  },
  {
    key: 'notifications.push.fcm_app_id', category: 'notifications', type: 'string',
    label: 'FCM app id', help: 'Firebase web app id.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 30,
    superAdminOnly: false, readOnly: false,
    schema: z.string().min(1).max(256),
  },
  {
    key: 'notifications.push.fcm_api_key', category: 'notifications', type: 'string',
    label: 'FCM API key', help: 'Firebase web API key (client key, not a legacy server key).',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 40,
    superAdminOnly: false, readOnly: false,
    schema: z.string().min(1).max(128),
  },
  {
    key: 'notifications.push.fcm_sender_id', category: 'notifications', type: 'string',
    label: 'FCM sender id', help: 'Firebase sender id.',
    isSecret: false, isPublic: true, mcpAccess: 'read', sortOrder: 50,
    superAdminOnly: false, readOnly: false,
    schema: z.string().min(1).max(64),
  },
  {
    key: 'notifications.push.fcm_service_account', category: 'notifications', type: 'json',
    label: 'FCM service account', help: 'Service account JSON used to sign pushes (secret).',
    isSecret: true, isPublic: false, mcpAccess: 'none', sortOrder: 60,
    superAdminOnly: false, readOnly: false,
    schema: z.string().max(10_240).refine(
      (v) => {
        // A malformed JSON must fail validation, not throw out of safeParse:
        // the thrown message would echo a fragment of the secret to the logs.
        try {
          return fcmServiceAccountSchema.safeParse(JSON.parse(v)).success;
        } catch {
          return false;
        }
      },
      { message: 'invalid service account JSON' },
    ),
  },
  {
    key: 'rate_limit.mobile_per_min', category: 'rate_limit', type: 'int',
    label: 'Mobile per minute', help: 'Requests per minute from the mobile app.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 10,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 10_000),
  },
  {
    key: 'rate_limit.api_key_per_min', category: 'rate_limit', type: 'int',
    label: 'API key per minute', help: 'Requests per minute per service key.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 20,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 10_000),
  },
  {
    key: 'rate_limit.write_per_min', category: 'rate_limit', type: 'int',
    label: 'Write per minute', help: 'Write requests per minute.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 30,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 10_000),
  },
  {
    key: 'rate_limit.public_per_min', category: 'rate_limit', type: 'int',
    label: 'Public per minute', help: 'Requests per minute for public doors.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 40,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 10_000),
  },
  {
    key: 'invitations.levels', category: 'invitations', type: 'json',
    label: 'Invitation levels', help: 'How many people each level may invite. Level 1 is invited by an administrator; level 2 by a level-1 member, and so on.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 10,
    superAdminOnly: false, readOnly: false,
    schema: invitationLevelsSchema,
  },
  {
    key: 'invitations.member_ttl_hours', category: 'invitations', type: 'int',
    label: 'Member link validity (hours)', help: 'How long a member invitation link stays valid before it expires. 48 hours by default. Links already handed out keep the lifetime they were created with.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 20,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 720),
  },
  {
    key: 'app.live_updates', category: 'instance', type: 'boolean',
    label: 'Live updates',
    help: 'Refresh open web screens when someone else changes a group or list. An open screen keeps one server function busy while it is visible.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 50,
    // The switch bills the instance: only a super_admin decides whether to pay it.
    superAdminOnly: true, readOnly: false,
    schema: z.boolean(),
  },
  {
    key: 'backups.enabled', category: 'backups', type: 'boolean',
    label: 'Backups enabled', help: 'Run the scheduled logical backup.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 10,
    superAdminOnly: false, readOnly: false,
    schema: z.boolean(),
  },
  {
    key: 'backups.every', category: 'backups', type: 'enum',
    label: 'Frequency', help: 'How often the scheduled backup runs. Hourly keeps the loss window at one hour.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 20,
    superAdminOnly: false, readOnly: false,
    schema: z.enum(['hourly', 'daily', 'weekly']),
  },
  {
    key: 'backups.hourly_mode', category: 'backups', type: 'enum',
    label: 'Hourly mode', help: 'interval: one run every 60 minutes; slot: the first run of the day waits for the slot hour.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 25,
    superAdminOnly: false, readOnly: false,
    schema: z.enum(['interval', 'slot']),
  },
  {
    key: 'backups.hour', category: 'backups', type: 'int',
    label: 'Slot hour', help: 'Hour of the day for daily and weekly backups, in the instance timezone.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 30,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(0, 23),
  },
  {
    key: 'backups.retention', category: 'backups', type: 'enum',
    label: 'Retention', help: 'Snapshot policy restic keeps: short, standard, long or last-n.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 40,
    superAdminOnly: false, readOnly: false,
    schema: z.enum(['short', 'standard', 'long', 'last-n']),
    validateCoherence(all) {
      if (all['backups.retention'] !== 'last-n') return;
      const keepLast = all['backups.keep_last'];
      if (keepLast === undefined || keepLast === null) {
        throw new Error('retention=last-n requires backups.keep_last');
      }
    },
  },
  {
    key: 'backups.keep_last', category: 'backups', type: 'int',
    label: 'Snapshots to keep', help: 'Only for the last-n retention: how many snapshots restic keeps.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 50,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 60),
  },
  {
    key: 'backups.drill_stale_days', category: 'backups', type: 'int',
    label: 'Drill staleness (days)', help: 'Warn when the last successful restore drill is older than this.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 60,
    superAdminOnly: false, readOnly: false,
    schema: intInRange(1, 365),
  },
  {
    key: 'integrations.google_client_id', category: 'integrations', type: 'string',
    label: 'Google OAuth client ID',
    help: 'Web client ID from Google Cloud Console. GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the deployment environment override this setting. Authorized redirect URI: <instance origin>/api/v1/dates/google/callback.',
    isSecret: false, isPublic: false, mcpAccess: 'none', sortOrder: 10,
    superAdminOnly: true, readOnly: false,
    schema: z.string().min(1).max(512),
  },
  {
    key: 'integrations.google_client_secret', category: 'integrations', type: 'string',
    label: 'Google OAuth client secret',
    help: 'Client secret of the Google OAuth web client (secret). GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the deployment environment override this setting.',
    isSecret: true, isPublic: false, mcpAccess: 'none', sortOrder: 20,
    superAdminOnly: true, readOnly: false,
    schema: z.string().min(1).max(512),
  },
];

const CATALOG_BY_KEY: Map<string, SettingMeta> = new Map(
  SETTINGS_CATALOG.map((meta) => [meta.key, meta]),
);

export function getSettingMeta(key: string): SettingMeta | undefined {
  return CATALOG_BY_KEY.get(key);
}

/** Default values from the spec table §4 (jsonb `value`, secrets have no default). */
export const CATALOG_DEFAULTS: Record<string, unknown> = {
  'instance.name': '027Apps',
  'instance.public_url': null,
  'demo.enabled': false,
  'localization.default_locale': 'en',
  'localization.timezone': 'UTC',
  'localization.default_currency': 'EUR',
  'localization.enabled_locales': ['en'],
  'security.jwt_expiry': 900,
  'security.cors_allowlist': [],
  'notifications.push.provider': 'none',
  'notifications.push.fcm_project_id': null,
  'notifications.push.fcm_app_id': null,
  'notifications.push.fcm_api_key': null,
  'notifications.push.fcm_sender_id': null,
  'notifications.push.fcm_service_account': null,
  'rate_limit.mobile_per_min': 120,
  'rate_limit.api_key_per_min': 30,
  'rate_limit.write_per_min': 10,
  'rate_limit.public_per_min': 30,
  'invitations.levels': [
    { level: 1, quota: 5 },
    { level: 2, quota: 2 },
    { level: 3, quota: 1 },
  ],
  'invitations.member_ttl_hours': 48,
  'instance.maintenance_mode': false,
  'app.live_updates': false,
  'backups.enabled': true,
  'backups.every': 'hourly',
  'backups.hourly_mode': 'interval',
  'backups.hour': 3,
  'backups.retention': 'standard',
  'backups.keep_last': 5,
  'backups.drill_stale_days': 90,
  'integrations.google_client_id': null,
  'integrations.google_client_secret': null,
};
