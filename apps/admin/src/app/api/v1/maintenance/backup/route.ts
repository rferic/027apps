import { getInfra, runInTransaction } from "@/lib/api/door";
import { authorizeCron } from "@/lib/cron-auth";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import { retentionArgs } from "@027apps/core/backups/retention.js";
import { createBackupService } from "@027apps/core/backups/service.js";

/**
 * GET /api/v1/maintenance/backup — the cron asks whether a run is due and,
 * when it is, claims it. It does not go through the door on purpose: the caller
 * is a platform cron, not a user or an API key.
 *
 * Response: `{ due: false, next_due_at }` or `{ due: true, run_id, retention,
 * retention_args }`. The workflow passes `retention_args` to restic and the
 * `run_id` back when it finishes. No secret, URL or DB error is echoed.
 */
export async function GET(req: Request) {
  const denied = authorizeCron(req);
  if (denied) return denied;

  try {
    const { settingsDeps } = await getInfra();
    const config = await loadBackupConfig(settingsDeps.db);
    if (!config.enabled) return Response.json({ due: false, enabled: false, next_due_at: null });

    const service = createBackupService({
      db: settingsDeps.db,
      withTransaction: runInTransaction,
      now: () => new Date(),
    });
    const result = await service.claimDueRun(config, "schedule");
    if ("due" in result) {
      return Response.json({
        due: false,
        enabled: true,
        next_due_at: result.nextDueAt.toISOString(),
      });
    }
    return Response.json({
      due: true,
      enabled: true,
      run_id: result.runId,
      retention: result.retention,
      retention_args: retentionArgs(result.retention),
    });
  } catch {
    // A failing endpoint must fail the tick, never leak SQL or credentials.
    return Response.json({ error: "internal" }, { status: 500 });
  }
}
