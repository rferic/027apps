import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { getInfra } from "@/lib/api/door";
import { prepareRestoreRun, type RestoreError } from "@/lib/restore-run";
import { protectedRefsFromEnv } from "@/lib/restore";
import { requireSessionCaller } from "@/lib/session-caller";
import { isProductionDeployment } from "@/lib/production-only";

const STATUS: Record<RestoreError, number> = {
  invalid_snapshot: 400,
  invalid_target: 400,
  conflict: 409,
  not_configured: 503,
  dispatch_failed: 502,
};

const bodySchema = z
  .object({
    snapshot: z.string().regex(/^(latest|[0-9a-f]{8,64})$/i),
    target_url: z.string().min(1).max(2_048),
  })
  .strict();

/**
 * POST /api/v1/backups/restore — prepares a restore into a non-productive
 * target. The URL is validated against the production one, encrypted, stored
 * for the job to read once, and never returned or logged.
 */
export async function POST(req: Request) {
  const { deps, auth, settingsDeps } = await getInfra();
  return withDoor(
    req,
    { scopes: ["settings:write"], auth, rateLimit: { identity: "user", limit: 3 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      if (!isProductionDeployment()) {
        return Response.json({ error: "not_available" }, { status: 403 });
      }
      const parsed = bodySchema.safeParse(ctx.body ?? {});
      if (!parsed.success) return Response.json({ error: "validation_failed" }, { status: 400 });

      const result = await prepareRestoreRun({
        db: settingsDeps.db,
        withTransaction: async (fn) => fn(settingsDeps.db),
        snapshot: parsed.data.snapshot,
        target: parsed.data.target_url,
        requestedBy: ctx.caller.kind === "session" ? ctx.caller.userId : undefined,
        productionUrl: process.env.SUPABASE_DB_URL,
        protectedRefs: protectedRefsFromEnv(),
      });
      if ("error" in result) {
        const status = STATUS[result.error];
        return Response.json({ error: result.error }, { status });
      }
      return Response.json({ run_id: result.runId }, { status: 202 });
    },
  );
}
