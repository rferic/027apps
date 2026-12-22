import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";

type Translator = (messages: TranslationMap) => string;

/**
 * Catalog metadata (`label`/`help`) travels from the Core as English API data,
 * not as UI copy: rendering it as-is leaves Settings in English on every
 * locale. These tables translate by canonical key with literal `t()` calls so
 * `i18n:scan` catalogues each string. An unknown key falls back to the API
 * text instead of inventing a label.
 */

/** One label per setting key in `packages/core/src/settings/catalog.ts`. */
const SETTING_LABELS: Record<string, Translator> = {
  "instance.name": (messages) => t("Instance name", messages),
  "instance.public_url": (messages) => t("Public URL", messages),
  "demo.enabled": (messages) => t("Demo data", messages),
  "instance.maintenance_mode": (messages) => t("Maintenance mode", messages),
  "app.live_updates": (messages) => t("Live updates", messages),
  "localization.default_locale": (messages) => t("Default locale", messages),
  "localization.timezone": (messages) => t("Timezone", messages),
  "localization.default_currency": (messages) => t("Default currency", messages),
  "localization.enabled_locales": (messages) => t("Enabled locales", messages),
  "security.jwt_expiry": (messages) => t("JWT expiry (s)", messages),
  "security.cors_allowlist": (messages) => t("CORS allowlist", messages),
  "notifications.push.provider": (messages) => t("Push provider", messages),
  "notifications.push.fcm_project_id": (messages) => t("FCM project id", messages),
  "notifications.push.fcm_app_id": (messages) => t("FCM app id", messages),
  "notifications.push.fcm_api_key": (messages) => t("FCM API key", messages),
  "notifications.push.fcm_sender_id": (messages) => t("FCM sender id", messages),
  "notifications.push.fcm_service_account": (messages) => t("FCM service account", messages),
  "rate_limit.mobile_per_min": (messages) => t("Mobile per minute", messages),
  "rate_limit.api_key_per_min": (messages) => t("API key per minute", messages),
  "rate_limit.write_per_min": (messages) => t("Write per minute", messages),
  "rate_limit.public_per_min": (messages) => t("Public per minute", messages),
  "invitations.levels": (messages) => t("Invitation levels", messages),
  "invitations.member_ttl_hours": (messages) => t("Member link validity (hours)", messages),
  "backups.enabled": (messages) => t("Backups enabled", messages),
  "backups.every": (messages) => t("Frequency", messages),
  "backups.hour": (messages) => t("Slot hour", messages),
  "backups.hourly_mode": (messages) => t("Hourly mode", messages),
  "backups.retention": (messages) => t("Retention", messages),
  "backups.keep_last": (messages) => t("Snapshots to keep", messages),
  "backups.drill_stale_days": (messages) => t("Drill staleness (days)", messages),
  "integrations.google_client_id": (messages) => t("Google OAuth client ID", messages),
  "integrations.google_client_secret": (messages) => t("Google OAuth client secret", messages),
};

/** One help line per setting key in the same catalog. */
const SETTING_HELPS: Record<string, Translator> = {
  "instance.name": (messages) => t("Public name of this 027Apps instance.", messages),
  "instance.public_url": (messages) =>
    t("https origin used for invitation links and deep links.", messages),
  "demo.enabled": (messages) =>
    t(
      "Allow installing sample members, categories and module data. Refused in production unless ALLOW_DEMO_DATA=true.",
      messages,
    ),
  "instance.maintenance_mode": (messages) =>
    t("Blocks writes with 503 while a restore or a destructive migration runs.", messages),
  "app.live_updates": (messages) =>
    t(
      "Refresh open web screens when someone else changes a group or list. An open screen keeps one server function busy while it is visible.",
      messages,
    ),
  "localization.default_locale": (messages) =>
    t("Locale for users without a preference.", messages),
  "localization.timezone": (messages) =>
    t("IANA timezone for dates shown by the instance.", messages),
  "localization.default_currency": (messages) =>
    t("ISO 4217 code, must exist and be enabled.", messages),
  "localization.enabled_locales": (messages) =>
    t("Subset of the 9 supported locales; en cannot be removed.", messages),
  "security.jwt_expiry": (messages) =>
    t("Supabase access token lifetime, reflected (read-only).", messages),
  "security.cors_allowlist": (messages) =>
    t("Origins allowed by the API door (max 20, no wildcard, no paths).", messages),
  "notifications.push.provider": (messages) => t("fcm or none.", messages),
  "notifications.push.fcm_project_id": (messages) => t("Firebase project id.", messages),
  "notifications.push.fcm_app_id": (messages) => t("Firebase web app id.", messages),
  "notifications.push.fcm_api_key": (messages) =>
    t("Firebase web API key (client key, not a legacy server key).", messages),
  "notifications.push.fcm_sender_id": (messages) => t("Firebase sender id.", messages),
  "notifications.push.fcm_service_account": (messages) =>
    t("Service account JSON used to sign pushes (secret).", messages),
  "rate_limit.mobile_per_min": (messages) => t("Requests per minute from the mobile app.", messages),
  "rate_limit.api_key_per_min": (messages) => t("Requests per minute per service key.", messages),
  "rate_limit.write_per_min": (messages) => t("Write requests per minute.", messages),
  "rate_limit.public_per_min": (messages) => t("Requests per minute for public doors.", messages),
  "invitations.levels": (messages) =>
    t(
      "How many people each level may invite. Level 1 is invited by an administrator; level 2 by a level-1 member, and so on.",
      messages,
    ),
  "invitations.member_ttl_hours": (messages) =>
    t(
      "How long a member invitation link stays valid before it expires. 48 hours by default. Links already handed out keep the lifetime they were created with.",
      messages,
    ),
  "backups.enabled": (messages) => t("Run the scheduled logical backup.", messages),
  "backups.every": (messages) =>
    t("How often the scheduled backup runs. Hourly keeps the loss window at one hour.", messages),
  "backups.hour": (messages) =>
    t("Hour of the day for daily and weekly backups, in the instance timezone.", messages),
  "backups.hourly_mode": (messages) =>
    t(
      "interval: one run every 60 minutes; slot: the first run of the day waits for the slot hour.",
      messages,
    ),
  "backups.retention": (messages) =>
    t("Snapshot policy restic keeps: short, standard, long or last-n.", messages),
  "backups.keep_last": (messages) =>
    t("Only for the last-n retention: how many snapshots restic keeps.", messages),
  "backups.drill_stale_days": (messages) =>
    t("Warn when the last successful restore drill is older than this.", messages),
  "integrations.google_client_id": (messages) =>
    t(
      "Web client ID from Google Cloud Console. GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the deployment environment override this setting. Authorized redirect URI: <instance origin>/api/v1/dates/google/callback.",
      messages,
    ),
  "integrations.google_client_secret": (messages) =>
    t(
      "Client secret of the Google OAuth web client (secret). GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the deployment environment override this setting.",
      messages,
    ),
};

const CATEGORY_LABELS: Record<string, Translator> = {
  instance: (messages) => t("Instance", messages),
  localization: (messages) => t("Localization", messages),
  security: (messages) => t("Security", messages),
  notifications: (messages) => t("Notifications", messages),
  rate_limit: (messages) => t("Rate limits", messages),
  invitations: (messages) => t("Invitations", messages),
  backups: (messages) => t("Backups", messages),
  integrations: (messages) => t("Integrations", messages),
};

const CATEGORY_HELPS: Record<string, Translator> = {
  instance: (messages) => t("Instance identity and public links.", messages),
  localization: (messages) => t("Languages, timezone and currency.", messages),
  security: (messages) => t("JWT, CORS and other security-relevant values.", messages),
  notifications: (messages) => t("Push notification provider (FCM).", messages),
  rate_limit: (messages) => t("Per-identity request limits (per minute).", messages),
  invitations: (messages) =>
    t("Who can join and how many people each member may bring.", messages),
  backups: (messages) => t("Scheduled logical backups and their retention.", messages),
  integrations: (messages) => t("External services such as Google Calendar.", messages),
};

export function settingLabel(
  key: string,
  messages: TranslationMap,
  fallback?: string,
): string {
  return SETTING_LABELS[key]?.(messages) ?? fallback ?? key;
}

export function settingHelp(
  key: string,
  messages: TranslationMap,
  fallback?: string,
): string {
  return SETTING_HELPS[key]?.(messages) ?? fallback ?? key;
}

export function categoryLabel(
  categoryKey: string,
  messages: TranslationMap,
  fallback?: string,
): string {
  return CATEGORY_LABELS[categoryKey]?.(messages) ?? fallback ?? categoryKey;
}

export function categoryHelp(
  categoryKey: string,
  messages: TranslationMap,
  fallback?: string,
): string {
  return CATEGORY_HELPS[categoryKey]?.(messages) ?? fallback ?? categoryKey;
}
