import { withDoor } from "@027apps/core/api/door.js";
import { bulkUpdateMovements, movementBulkSchema } from "@027apps/finances/movements.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

/**
 * POST /api/v1/finances/movements/bulk — preview or apply one audited
 * classification update over the filtered movements of a group.
 */
export async function POST(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: movementBulkSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) =>
      noStoreJson(
        await bulkUpdateMovements(finances, callerId(ctx.caller), ctx.body),
      ),
  );
}
