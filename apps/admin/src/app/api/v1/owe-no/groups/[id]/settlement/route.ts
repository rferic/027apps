import { withDoor } from "@027apps/core/api/door.js";
import { json, oweDeps } from "@/lib/owe-no";
import { settlementView } from "@/lib/owe-no-operations";

/** GET /api/v1/owe-no/groups/{id}/settlement — who pays whom, and how few. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["balances:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120 } },
    door,
    async (ctx) => json(await settlementView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}
