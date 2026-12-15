import { withDoor } from "@027apps/core/api/door.js";
import { listImportOptions } from "@027apps/finances/movements.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

/** GET /api/v1/finances/envelopes — active report envelopes visible to the caller. */
export async function GET(req: Request) {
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
    async (ctx) => json({ envelopes: (await listImportOptions(finances, callerId(ctx.caller))).envelopes }),
  );
}
