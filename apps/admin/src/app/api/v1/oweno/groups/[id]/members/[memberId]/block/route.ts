import { withDoor } from "@027apps/core/api/door.js";
import { canonicalOweRoute, oweDeps } from "@/lib/owe-no";
import { blockMemberAction, unblockMemberAction } from "@/lib/owe-no-operations";

/** POST/DELETE /api/v1/oweno/groups/{id}/members/{memberId}/block (creator). */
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
      rateLimit: { identity: "user", limit: 30, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const mode = new URL(req.url).searchParams.get("mode") === "ghost" ? "ghost" : "settle";
      await blockMemberAction({ owe, userId: callerId(ctx.caller) }, id, memberId, mode);
      return { status: 204, body: null };
    },
  );
}

export async function DELETE(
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
      rateLimit: { identity: "user", limit: 30, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      await unblockMemberAction({ owe, userId: callerId(ctx.caller) }, id, memberId);
      return { status: 204, body: null };
    },
  );
}
