import { withDoor } from "@027apps/core/api/door.js";
import { getInfra } from "@/lib/api/door";
import { loadBackupOverview } from "@/lib/backups";
import { requireSessionCaller } from "@/lib/session-caller";

/** GET /api/v1/backups — history, last backup/drill and the maintenance flag. */
export async function GET(req: Request) {
  const { deps, auth } = await getInfra();
  return withDoor(
    req,
    { scopes: ["settings:read"], auth, rateLimit: { identity: "user", limit: 60 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      return Response.json(await loadBackupOverview());
    },
  );
}
