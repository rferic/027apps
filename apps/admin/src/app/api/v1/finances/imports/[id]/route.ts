import { withDoor } from "@027apps/core/api/door.js";
import { getImport } from "@027apps/finanzas/imports.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

/** GET /api/v1/finances/imports/{id} — one import and its movement counts. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
    async (ctx) => json({ import: await getImport(finanzas, callerId(ctx.caller), id) }),
  );
}
