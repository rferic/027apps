import { withDoor } from "@027apps/core/api/door.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { summaryView } from "@/lib/owe-no-operations";

/** GET /api/v1/oweno/groups/{id}/summary — the app's month and history view. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read"],
      moduleKey: "owe-no",
      auth,
      rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => json(await summaryView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}
