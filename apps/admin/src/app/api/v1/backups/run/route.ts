import { withDoor } from "@027apps/core/api/door.js";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import { createBackupService } from "@027apps/core/backups/service.js";
import { DomainError } from "@027apps/core/errors.js";
import { getInfra } from "@/lib/api/door";
import { dispatchWorkflow } from "@/lib/github-dispatch";
import { requireSessionCaller } from "@/lib/session-caller";
import { isProductionDeployment } from "@/lib/production-only";

/**
 * POST /api/v1/backups/run — claims a manual run and dispatches `backup.yml`.
 * A run already in flight answers 409 without creating a row or dispatching;
 * a missing PAT is a typed 503, never a 500.
 */
export async function POST(req: Request) {
  const { deps, auth, settingsDeps } = await getInfra();
  return withDoor(
    req,
    { scopes: ["settings:write"], auth, rateLimit: { identity: "user", limit: 10 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      if (!isProductionDeployment()) {
        return Response.json({ error: "not_available" }, { status: 403 });
      }
      const config = await loadBackupConfig(settingsDeps.db);
      const service = createBackupService({
        db: settingsDeps.db,
        withTransaction: async (fn) => fn(settingsDeps.db),
        now: () => new Date(),
      });

      let claim;
      try {
        claim = await service.claimDueRun(
          config,
          "manual",
          ctx.caller.kind === "session" ? ctx.caller.userId : undefined,
        );
      } catch (error) {
        if (error instanceof DomainError && error.code === "conflict") {
          return Response.json({ error: "conflict" }, { status: 409 });
        }
        throw error;
      }
      if ("due" in claim) return Response.json({ error: "conflict" }, { status: 409 });

      const dispatched = await dispatchWorkflow("backup.yml", {
        run_id: claim.runId,
        retention: JSON.stringify(claim.retention),
      });
      if (!dispatched.ok) {
        // Do not leave a running row blocking the next tick for 40 minutes.
        await service.finishRun(claim.runId, {
          status: "failed",
          error: `dispatch: ${dispatched.code}`,
        });
        return Response.json(
          { error: dispatched.code },
          { status: dispatched.code === "not_configured" ? 503 : 502 },
        );
      }
      return { status: 202, body: { run_id: claim.runId } };
    },
  );
}
