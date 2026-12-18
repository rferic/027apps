import { routeOf, withDoor } from "@027apps/core/api/door.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { DomainError } from "@027apps/core/errors.js";
import { createPostgresAiConnectorStore } from "@027apps/core/ai/connectors.js";
import { createAiGateway, type AiGateway, type AiSelection } from "@027apps/core/ai/gateway.js";
import { createPostgresAiUsageStore } from "@027apps/core/ai/usage.js";
import type { Caller, JsonValue } from "@027apps/core/api/types.js";
import type { FinancesDeps } from "@027apps/finances/service.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { parseFinancesAiSetting, toAiSelection } from "@/lib/finances-ai";

/** Finances speaks through the door with its own module scopes, never Core roles. */
export async function financesDeps(): Promise<{
  door: Parameters<typeof withDoor>[2];
  auth: Parameters<typeof withDoor>[1]["auth"];
  finances: FinancesDeps;
  settingsDeps: Awaited<ReturnType<typeof getInfra>>["settingsDeps"];
  settingsEncryptionKey: string | undefined;
  callerId: (caller: Caller) => string;
}> {
  const { deps, auth, settingsDeps } = await getInfra();
  return {
    door: deps,
    auth,
    finances: { db: settingsDeps.db, withTransaction: runInTransaction },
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

/**
 * Core AI gateway wired to the instance connectors and usage store. The module
 * owns the prompt, schema, validation and review; the gateway records one
 * `ai_usage` row per model call (extraction phases share it).
 */
export function extractionGateway(
  settingsDeps: Awaited<ReturnType<typeof getInfra>>["settingsDeps"],
): Pick<AiGateway, "complete"> {
  const db = settingsDeps.db;
  const usage = createPostgresAiUsageStore(db, {
    withTransaction: settingsDeps.withTransaction,
  });
  const connectors = {
    store: createPostgresAiConnectorStore(db),
    encryption: settingsDeps.encryption ?? null,
    usage,
  };
  return createAiGateway({ connectors, usage });
}

export async function readInstanceTimeZone(db: QueryClient): Promise<string | null> {
  try {
    const { rows } = await db.query(
      "select value from public.settings where key = 'localization.timezone'",
    );
    const value = rows[0]?.value;
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  } catch {
    // A missing or unreadable setting falls back to UTC in the use case.
  }
  return null;
}

export interface FinancesSettings {
  ocrEnabled: boolean;
  maxFileMb: number;
  maxPages: number;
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

export async function readFinancesSettings(db: SettingsDb): Promise<FinancesSettings> {
  const { rows } = await db.query(
    `select key, value from public.settings
      where key in ('finances.ocr_enabled',
                    'finances.max_file_mb', 'finances.max_pages')`,
  );
  const valueOf = (key: string): unknown => rows.find((row) => row.key === key)?.value;
  const rawOcr = valueOf("finances.ocr_enabled");
  return {
    ocrEnabled: typeof rawOcr === "boolean" ? rawOcr : true,
    maxFileMb: boundedIntegerSetting(valueOf("finances.max_file_mb"), 4, 1, 4),
    maxPages: boundedIntegerSetting(valueOf("finances.max_pages"), 60, 1, 200),
  };
}

/**
 * The module's AI selection (`finances.ai`): chosen connector + model, prices
 * and token budgets, plus ordered fallbacks. Connectors/credentials remain
 * Core-global (`public.ai_connectors`); only this per-call selection lives in
 * the module. A missing or malformed setting returns `null` (no AI configured)
 * instead of guessing prices.
 */
export async function readFinancesAiSelection(db: SettingsDb): Promise<AiSelection | null> {
  const { rows } = await db.query(
    `select value from public.settings where key = 'finances.ai'`,
  );
  const setting = parseFinancesAiSetting(rows[0]?.value);
  return setting ? toAiSelection(setting) : null;
}

type PanelAdminCaller = Caller & { kind: "session"; role: "admin" | "super_admin" };

/** Panel admins may name another existing user as owner of an account they create. */
export function isPanelAdmin(caller: Caller): caller is PanelAdminCaller {
  return caller.kind === "session" && (caller.role === "admin" || caller.role === "super_admin");
}

/** Plain JSON at the door boundary. */
export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}

/** Sensitive Finance responses must never be stored by a browser or proxy. */
export function noStoreJson<T>(value: T, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      pragma: "no-cache",
    },
  });
}

export { routeOf };
