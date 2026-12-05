import { authorizeCron } from "@/lib/cron-auth";
import { getInfra } from "@/lib/api/door";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import { createBackupService } from "@027apps/core/backups/service.js";
import { DomainError } from "@027apps/core/errors.js";

/**
 * POST /api/v1/maintenance/backups/drill — the quarterly workflow claims its
 * row before restoring. A manual drill already claimed by the panel passes its
 * id instead and never calls this.
 */
export async function POST(req: Request) {
  const denied = authorizeCron(req);
  if (denied) return denied;
  try {
    const { settingsDeps } = await getInfra();
    const config = await loadBackupConfig(settingsDeps.db);
    const service = createBackupService({
      db: settingsDeps.db,
      withTransaction: async (fn) => fn(settingsDeps.db),
      now: () => new Date(),
    });
    const claim = await service.claimDueRun(config, "drill");
    if ("due" in claim) return Response.json({ error: "conflict" }, { status: 409 });
    return Response.json({ run_id: claim.runId });
  } catch (error) {
    if (error instanceof DomainError && error.code === "conflict") {
      return Response.json({ error: "conflict" }, { status: 409 });
    }
    return Response.json({ error: "internal" }, { status: 500 });
  }
}
