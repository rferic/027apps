import { withDoor } from "@027apps/core/api/door.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { importMappingView } from "@/lib/owe-no-operations";

/** GET /api/v1/oweno/groups/{id}/imports/mapping — members and accounts (creator). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      rateLimit: { identity: "user", limit: 60, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => json(await importMappingView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}
