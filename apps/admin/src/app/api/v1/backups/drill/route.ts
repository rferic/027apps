import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import { createBackupService } from "@027apps/core/backups/service.js";
import { DomainError } from "@027apps/core/errors.js";
import { getInfra } from "@/lib/api/door";
import { dispatchWorkflow } from "@/lib/github-dispatch";
import { requireSessionCaller } from "@/lib/session-caller";
import { isProductionDeployment } from "@/lib/production-only";

const bodySchema = z
  .object({ snapshot: z.string().regex(/^(latest|[0-9a-f]{8,64})$/i).default("latest") })
  .strict();

async function claimDrill(db: Parameters<typeof loadBackupConfig>[0], requestedBy?: string) {
  const config = await loadBackupConfig(db);
  const service = createBackupService({
    db,
    withTransaction: async (fn) => fn(db),
    now: () => new Date(),
  });
  try {
    const claim = await service.claimDueRun(config, "drill", requestedBy);
    if ("due" in claim) return { error: "conflict" as const };
    return { runId: claim.runId, service };
  } catch (error) {
    if (error instanceof DomainError && error.code === "conflict") return { error: "conflict" as const };
    throw error;
  }
}

/** POST /api/v1/backups/drill — claims a drill and dispatches the restore. */
export async function POST(req: Request) {
  const { deps, auth, settingsDeps } = await getInfra();
  return withDoor(
    req,
    { scopes: ["settings:write"], auth, rateLimit: { identity: "user", limit: 5 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      if (!isProductionDeployment()) {
        return Response.json({ error: "not_available" }, { status: 403 });
      }
      const parsed = bodySchema.safeParse(ctx.body ?? {});
      if (!parsed.success) return Response.json({ error: "validation_failed" }, { status: 400 });

      const claimed = await claimDrill(settingsDeps.db, ctx.caller.kind === "session" ? ctx.caller.userId : undefined);
      if ("error" in claimed) return Response.json({ error: "conflict" }, { status: 409 });
      const { runId, service } = claimed;

      const dispatched = await dispatchWorkflow("restore-drill.yml", {
        run_id: runId,
        snapshot: parsed.data.snapshot,
      });
      if (!dispatched.ok) {
        await service.finishRun(runId, {
          status: "failed",
          error: `dispatch: ${dispatched.code}`,
        });
        return Response.json(
          { error: dispatched.code },
          { status: dispatched.code === "not_configured" ? 503 : 502 },
        );
      }
      return Response.json({ run_id: runId }, { status: 202 });
    },
  );
}
