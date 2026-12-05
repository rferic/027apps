import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { loadBackupConfig } from "@027apps/core/backups/config.js";
import { createBackupService } from "@027apps/core/backups/service.js";
import { DomainError } from "@027apps/core/errors.js";
import { getInfra } from "@/lib/api/door";
import { dispatchWorkflow } from "@/lib/github-dispatch";
import { requireSessionCaller } from "@/lib/session-caller";

const bodySchema = z
  .object({ snapshot: z.string().regex(/^(latest|[0-9a-f]{8,64})$/i).default("latest") })
  .strict();

/** POST /api/v1/backups/drill — claims a drill and dispatches the restore. */
export async function POST(req: Request) {
  const { deps, auth, settingsDeps } = await getInfra();
  return withDoor(
    req,
    { scopes: ["settings:write"], auth, rateLimit: { identity: "user", limit: 5 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      const parsed = bodySchema.safeParse(ctx.body ?? {});
      if (!parsed.success) return Response.json({ error: "validation_failed" }, { status: 400 });

      const config = await loadBackupConfig(settingsDeps.db);
      const service = createBackupService({
        db: settingsDeps.db,
        withTransaction: async (fn) => fn(settingsDeps.db),
        now: () => new Date(),
      });
      let claim;
      try {
        claim = await service.claimDueRun(config, "drill", ctx.caller.kind === "session" ? ctx.caller.userId : undefined);
      } catch (error) {
        if (error instanceof DomainError && error.code === "conflict") {
          return Response.json({ error: "conflict" }, { status: 409 });
        }
        throw error;
      }
      if ("due" in claim) return Response.json({ error: "conflict" }, { status: 409 });

      const dispatched = await dispatchWorkflow("restore-drill.yml", {
        run_id: claim.runId,
        snapshot: parsed.data.snapshot,
      });
      if (!dispatched.ok) {
        await service.finishRun(claim.runId, {
          status: "failed",
          error: `dispatch: ${dispatched.code}`,
        });
        return Response.json(
          { error: dispatched.code },
          { status: dispatched.code === "not_configured" ? 503 : 502 },
        );
      }
      return Response.json({ run_id: claim.runId }, { status: 202 });
    },
  );
}
