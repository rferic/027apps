"use server";

import { redirect } from "next/navigation";
import { createBackupService } from "@027apps/core/backups/service.js";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import { DomainError } from "@027apps/core/errors.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { dispatchWorkflow } from "@/lib/github-dispatch";
import { requirePanel } from "@/lib/panel-guard";
import { prepareRestoreRun } from "@/lib/restore-run";
import { protectedRefsFromEnv } from "@/lib/restore";
import { isProductionDeployment } from "@/lib/production-only";

/**
 * Panel actions: claim a manual run and dispatch the workflow. A run already in
 * flight is a notice, not a stack trace; a missing PAT is a typed message.
 */
export async function runBackupNow() {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect("/panel");
  if (!isProductionDeployment()) redirect("/panel/backups?error=not_available");

  const { settingsDeps } = await getInfra();
  const config = await loadBackupConfig(settingsDeps.db);
  const service = createBackupService({
    db: settingsDeps.db,
    withTransaction: runInTransaction,
    now: () => new Date(),
  });

  let runId: string;
  let retention: string;
  try {
    const claim = await service.claimDueRun(config, "manual", gate.user.id);
    if ("due" in claim) redirect("/panel/backups?notice=busy");
    runId = claim.runId;
    retention = JSON.stringify(claim.retention);
  } catch (error) {
    if (error instanceof DomainError && error.code === "conflict") {
      redirect("/panel/backups?notice=busy");
    }
    throw error;
  }

  const dispatched = await dispatchWorkflow("backup.yml", { run_id: runId, retention });
  if (!dispatched.ok) {
    await service.finishRun(runId, { status: "failed", error: `dispatch: ${dispatched.code}` });
    redirect(`/panel/backups?error=${dispatched.code}`);
  }
  redirect("/panel/backups?notice=started");
}

async function claimDrillRun(
  db: Parameters<typeof loadBackupConfig>[0],
  userId: string,
) {
  const config = await loadBackupConfig(db);
  const service = createBackupService({
    db,
    withTransaction: runInTransaction,
    now: () => new Date(),
  });
  try {
    const claim = await service.claimDueRun(config, "drill", userId);
    if ("due" in claim) redirect("/panel/backups?notice=busy");
    return { runId: claim.runId, service };
  } catch (error) {
    if (error instanceof DomainError && error.code === "conflict") {
      redirect("/panel/backups?notice=busy");
    }
    throw error;
  }
}

export async function runDrill(formData: FormData) {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect("/panel");
  if (!isProductionDeployment()) redirect("/panel/backups?error=not_available");

  const snapshot = String(formData.get("snapshot") ?? "latest").trim() || "latest";
  if (!/^(latest|[0-9a-f]{8,64})$/i.test(snapshot)) {
    redirect("/panel/backups?error=invalid_snapshot");
  }

  const { settingsDeps } = await getInfra();
  const { runId, service } = await claimDrillRun(settingsDeps.db, gate.user.id);
  const dispatched = await dispatchWorkflow("restore-drill.yml", { run_id: runId, snapshot });
  if (!dispatched.ok) {
    await service.finishRun(runId, { status: "failed", error: `dispatch: ${dispatched.code}` });
    redirect(`/panel/backups?error=${dispatched.code}`);
  }
  redirect("/panel/backups?notice=drill");
}

export async function restoreToTarget(formData: FormData) {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect("/panel");
  if (!isProductionDeployment()) redirect("/panel/backups?error=not_available");

  const { settingsDeps } = await getInfra();
  const result = await prepareRestoreRun({
    db: settingsDeps.db,
    withTransaction: runInTransaction,
    snapshot: String(formData.get("snapshot") ?? "").trim(),
    target: String(formData.get("target_url") ?? "").trim(),
    requestedBy: gate.user.id,
    productionUrl: process.env.SUPABASE_DB_URL,
    protectedRefs: protectedRefsFromEnv(),
  });
  if ("error" in result) redirect(`/panel/backups?error=${result.error}`);
  redirect("/panel/backups?notice=restore");
}

export async function verifyCredentials() {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect("/panel");
  if (!isProductionDeployment()) redirect("/panel/backups?error=not_available");

  const dispatched = await dispatchWorkflow("backup.yml", { verify: "true" });
  if (!dispatched.ok) redirect(`/panel/backups?error=${dispatched.code}`);
  redirect("/panel/backups?notice=verified");
}
