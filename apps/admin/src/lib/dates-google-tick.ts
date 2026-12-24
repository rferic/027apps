/**
 * Google Calendar sync tick for the existing maintenance cron (owner decision
 * 232). Missing configuration is a no-op; a connection failure is recorded on
 * its connection and never crashes the module-jobs tick.
 */

import type { EncryptionKeyPort } from "@027apps/core/crypto.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { runInTransaction } from "@/lib/api/door";
import { createGoogleRuntime } from "@/lib/dates-google";
import { runDueGoogleSyncs } from "@027apps/dates/google/sync.js";

export interface GoogleSyncTickResult {
  configured: boolean;
  connections: number;
  synced: number;
  needs_reauth: number;
  errors: number;
}

export async function runGoogleSyncTick(input: {
  db: QueryClient;
  encryption: EncryptionKeyPort | null;
  now?: Date;
  limit?: number;
}): Promise<GoogleSyncTickResult> {
  const empty: GoogleSyncTickResult = {
    configured: false,
    connections: 0,
    synced: 0,
    needs_reauth: 0,
    errors: 0,
  };
  try {
    // First gate: the independent Google tick must not run unless Dates is
    // active, whatever connections exist. This is the same lifecycle decision
    // the REST and MCP doors enforce per request (F-01).
    const { rows: registry } = await input.db.query(
      "select 1 from public.module_registry where key = 'dates' and state = 'active'",
    );
    if (registry.length === 0) return empty;
    const runtime = await createGoogleRuntime({
      db: input.db,
      encryption: input.encryption,
      withTransaction: runInTransaction,
      now: input.now ? () => input.now! : undefined,
    });
    if (!runtime) return empty;
    const result = await runDueGoogleSyncs(runtime.deps, { limit: input.limit });
    return {
      configured: true,
      connections: result.connections,
      synced: result.synced,
      needs_reauth: result.needs_reauth,
      errors: result.errors,
    };
  } catch {
    return { ...empty, errors: 1 };
  }
}
