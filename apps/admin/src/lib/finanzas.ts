import { routeOf, withDoor } from "@027apps/core/api/door.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { DomainError } from "@027apps/core/errors.js";
import type { Caller, JsonValue } from "@027apps/core/api/types.js";
import type { FinanzasDeps } from "@027apps/finanzas/service.js";

/** Finances speaks through the door with its own module scopes, never Core roles. */
export async function finanzasDeps(): Promise<{
  door: Parameters<typeof withDoor>[2];
  auth: Parameters<typeof withDoor>[1]["auth"];
  finanzas: FinanzasDeps;
  settingsDeps: Awaited<ReturnType<typeof getInfra>>["settingsDeps"];
  settingsEncryptionKey: string | undefined;
  callerId: (caller: Caller) => string;
}> {
  const { deps, auth, settingsDeps } = await getInfra();
  return {
    door: deps,
    auth,
    finanzas: { db: settingsDeps.db, withTransaction: runInTransaction },
    settingsDeps,
    settingsEncryptionKey: process.env.SETTINGS_ENCRYPTION_KEY,
    callerId(caller) {
      if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
        return caller.userId;
      }
      throw new DomainError("insufficient_scope");
    },
  };
}

export interface FinanzasSettings {
  ocrEnabled: boolean;
  maxFileMb: number;
  maxPages: number;
}

export interface AiConnectorsSetting {
  primary: string;
  fallbacks: string[];
}

interface SettingsDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * Reads the module settings used by extraction with the manifest defaults as a
 * floor. A malformed value falls back to the default instead of crashing a
 * request; the module settings screen validates before saving.
 */
function boundedIntegerSetting(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return fallback;
  return value >= min && value <= max ? value : fallback;
}

export async function readFinanzasSettings(db: SettingsDb): Promise<FinanzasSettings> {
  const { rows } = await db.query(
    `select key, value from public.settings
      where key in ('finanzas.ocr_enabled',
                    'finanzas.max_file_mb', 'finanzas.max_pages')`,
  );
  const valueOf = (key: string): unknown => rows.find((row) => row.key === key)?.value;
  const rawOcr = valueOf("finanzas.ocr_enabled");
  return {
    ocrEnabled: typeof rawOcr === "boolean" ? rawOcr : true,
    maxFileMb: boundedIntegerSetting(valueOf("finanzas.max_file_mb"), 4, 1, 4),
    maxPages: boundedIntegerSetting(valueOf("finanzas.max_pages"), 60, 1, 200),
  };
}

/**
 * Active AI connectors are instance infrastructure (Administración → IA), not
 * a per-module setting: the ordered non-archived connectors become the
 * gateway's primary and fallback chain. The gateway itself skips connectors
 * that are no_balance, error or unreadable.
 */
export async function readActiveAiConnectors(db: SettingsDb): Promise<AiConnectorsSetting> {
  const { rows } = await db.query(
    `select id from public.ai_connectors
      where archived_at is null
      order by sort_order asc, created_at asc, id asc`,
  );
  const ids = rows.map((row) => String(row.id));
  return { primary: ids[0] ?? "", fallbacks: ids.slice(1) };
}

/** Panel admins see every account so they can find and rescue orphaned ones. */
export function isPanelAdmin(caller: Caller): boolean {
  return caller.kind === "session" && (caller.role === "admin" || caller.role === "super_admin");
}

/** Plain JSON at the door boundary. */
export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}

export { routeOf };
