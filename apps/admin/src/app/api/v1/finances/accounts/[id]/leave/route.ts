import { withDoor } from "@027apps/core/api/door.js";
import { leaveAccount } from "@027apps/finances/service.js";
import { financesDeps, routeOf } from "@/lib/finances";

/** POST /api/v1/finances/accounts/{id}/leave — the caller leaves the account. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      await leaveAccount(finances, callerId(ctx.caller), id);
      return new Response(null, { status: 204 });
    },
  );
}
