import { withDoor } from "@027apps/core/api/door.js";
import { leaveAccount } from "@027apps/finanzas/service.js";
import { finanzasDeps, routeOf } from "@/lib/finanzas";

/** POST /api/v1/finances/accounts/{id}/leave — the caller leaves the account. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      await leaveAccount(finanzas, callerId(ctx.caller), id);
      return new Response(null, { status: 204 });
    },
  );
}
