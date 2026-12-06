import { getInfra } from "@/lib/api/door";
import { readMaintenanceMode } from "@/lib/maintenance";
import { createBackupService } from "@027apps/core/backups/service.js";
import type { BackupRun } from "@027apps/core/backups/types.js";

export interface BackupOverview {
  runs: BackupRun[];
  lastBackup: BackupRun | null;
  /** Last **successful** drill; a failed one does not reset the age. */
  lastDrill: BackupRun | null;
  drillAgeDays: number | null;
  drillStale: boolean;
  staleDays: number;
  maintenance: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function drillAgeDays(lastDrill: BackupRun | null, now: Date): number | null {
  const finished = lastDrill?.finishedAt ?? lastDrill?.claimedAt ?? null;
  return finished ? Math.floor((now.getTime() - finished.getTime()) / DAY_MS) : null;
}

export function isDrillStale(ageDays: number | null, staleDays: number): boolean {
  return ageDays === null || ageDays > staleDays;
}

export async function loadBackupOverview(now = new Date()): Promise<BackupOverview> {
  const { settingsDeps } = await getInfra();
  const service = createBackupService({
    db: settingsDeps.db,
    withTransaction: async (fn) => fn(settingsDeps.db),
    now: () => now,
  });
  const runs = await service.listRuns(50);
  const lastBackup = runs.find((run) => run.status === "success") ?? null;
  const lastDrill = runs.find((run) => run.trigger === "drill" && run.status === "success") ?? null;

  const { rows } = await settingsDeps.db.query(
    `select value from public.settings where key = 'backups.drill_stale_days'`,
  );
  const staleDays = Number(rows[0]?.value ?? 90);
  const age = drillAgeDays(lastDrill, now);

  return {
    runs,
    lastBackup,
    lastDrill,
    drillAgeDays: age,
    drillStale: isDrillStale(age, staleDays),
    staleDays,
    maintenance: await readMaintenanceMode(settingsDeps.db),
  };
}
