import { withDoor } from "@027apps/core/api/door.js";
import { canonicalOweRoute, oweDeps } from "@/lib/owe-no";
import { declineInvitationAction } from "@/lib/owe-no-operations";

/** POST /api/v1/oweno/groups/{id}/members/decline — the invitee declines. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      rateLimit: { identity: "user", limit: 20, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      await declineInvitationAction({ owe, userId: callerId(ctx.caller) }, id);
      return { status: 204, body: null };
    },
  );
}
