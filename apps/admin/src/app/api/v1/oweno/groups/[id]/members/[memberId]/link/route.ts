import { withDoor } from "@027apps/core/api/door.js";
import { linkMemberSchema } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, oweDeps } from "@/lib/owe-no";
import { linkMemberAction } from "@/lib/owe-no-operations";

/** POST /api/v1/oweno/groups/{id}/members/{memberId}/link — the creator links a name. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> },
) {
  const { id, memberId } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: linkMemberSchema,
      rateLimit: { identity: "user", limit: 30, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { user_id: string };
      await linkMemberAction({ owe, userId: callerId(ctx.caller) }, id, memberId, body.user_id);
      return { status: 204, body: null };
    },
  );
}
