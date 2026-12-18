import { withDoor } from "@027apps/core/api/door.js";
import { getImport } from "@027apps/finances/imports.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

/** GET /api/v1/finances/imports/{id} — one import and its movement counts. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => noStoreJson({ import: await getImport(finances, callerId(ctx.caller), id) }),
  );
}
