import { withDoor } from "@027apps/core/api/door.js";
import { listImportOptions } from "@027apps/finanzas/movements.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

/** GET /api/v1/finances/envelopes — active report envelopes visible to the caller. */
export async function GET(req: Request) {
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => json({ envelopes: (await listImportOptions(finanzas, callerId(ctx.caller))).envelopes }),
  );
}
