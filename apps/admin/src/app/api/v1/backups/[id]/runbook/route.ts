import { withDoor } from "@027apps/core/api/door.js";
import { createBackupService } from "@027apps/core/backups/service.js";
import { backupRunbook } from "@027apps/core/backups/runbook.js";
import { getInfra } from "@/lib/api/door";
import { requireSessionCaller } from "@/lib/session-caller";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/v1/backups/{id}/runbook — markdown with the snapshot already filled. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { deps, auth, settingsDeps } = await getInfra();
  const { id } = await params;
  return withDoor(
    req,
    { scopes: ["settings:read"], auth, rateLimit: { identity: "user", limit: 30 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      if (!UUID_PATTERN.test(id)) return new Response(null, { status: 404 });
      const service = createBackupService({
        db: settingsDeps.db,
        withTransaction: async (fn) => fn(settingsDeps.db),
        now: () => new Date(),
      });
      const run = await service.getRun(id);
      if (!run) return new Response(null, { status: 404 });
      return new Response(backupRunbook(run, { projectRef: "027apps" }), {
        headers: { "content-type": "text/markdown; charset=utf-8" },
      });
    },
  );
}
