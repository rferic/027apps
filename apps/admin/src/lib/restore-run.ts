import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import {
  createBackupService,
  type TransactionRunner,
} from "@027apps/core/backups/service.js";
import { DomainError } from "@027apps/core/errors.js";
import { dispatchWorkflow } from "./github-dispatch";
import { encryptTargetUrl, isProtectedTarget, normalizeTargetUrl } from "./restore";

export type RestoreError =
  | "invalid_snapshot"
  | "invalid_target"
  | "conflict"
  | "not_configured"
  | "dispatch_failed";

export type PrepareRestoreResult = { runId: string } | { error: RestoreError };

/**
 * Shared by the panel action and `POST /api/v1/backups/restore`: validates the
 * destination against production, claims the run, stores the encrypted URL and
 * dispatches the job. The URL is never returned.
 */
const SNAPSHOT_PATTERN = /^(latest|[0-9a-f]{8,64})$/i;

function validationError(
  snapshot: string,
  target: string,
  productionUrl: string | null | undefined,
  protectedRefs: readonly string[],
): RestoreError | null {
  if (!SNAPSHOT_PATTERN.test(snapshot)) return "invalid_snapshot";
  // Without the production URL there is no way to prove the target is not
  // production: fail closed instead of allowing an unguarded restore.
  if (!productionUrl) return "invalid_target";
  if (!normalizeTargetUrl(target) || isProtectedTarget(target, protectedRefs, productionUrl)) {
    return "invalid_target";
  }
  return null;
}

async function claimRestore(
  service: ReturnType<typeof createBackupService>,
  db: QueryClient,
  requestedBy?: string,
): Promise<{ runId: string } | { error: RestoreError }> {
  const config = await loadBackupConfig(db);
  try {
    const claim = await service.claimDueRun(config, "restore", requestedBy);
    if ("due" in claim) return { error: "conflict" };
    return { runId: claim.runId };
  } catch (error) {
    if (error instanceof DomainError && error.code === "conflict") return { error: "conflict" };
    throw error;
  }
}

export async function prepareRestoreRun(input: {
  db: QueryClient;
  withTransaction: TransactionRunner;
  snapshot: string;
  target: string;
  requestedBy?: string;
  productionUrl?: string | null;
  protectedRefs?: readonly string[];
}): Promise<PrepareRestoreResult> {
  const invalid = validationError(
    input.snapshot,
    input.target,
    input.productionUrl,
    input.protectedRefs ?? [],
  );
  if (invalid) return { error: invalid };

  const service = createBackupService({
    db: input.db,
    withTransaction: input.withTransaction,
    now: () => new Date(),
  });
  const claimed = await claimRestore(service, input.db, input.requestedBy);
  if ("error" in claimed) return claimed;

  const encrypted = await encryptTargetUrl(input.target);
  if (!encrypted) {
    await service.finishRun(claimed.runId, { status: "failed", error: "encryption unavailable" });
    return { error: "not_configured" };
  }
  await service.saveTargetUrl(claimed.runId, encrypted);

  const dispatched = await dispatchWorkflow("restore-target.yml", {
    run_id: claimed.runId,
    snapshot: input.snapshot,
  });
  if (!dispatched.ok) {
    // The job will never read it: do not leave the encrypted target at rest.
    await service.clearTargetUrl(claimed.runId);
    await service.finishRun(claimed.runId, { status: "failed", error: `dispatch: ${dispatched.code}` });
    return { error: dispatched.code };
  }
  return { runId: claimed.runId };
}
