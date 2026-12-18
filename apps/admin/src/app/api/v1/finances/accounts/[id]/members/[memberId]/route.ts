import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { changeMemberRole, removeMember } from "@027apps/finances/service.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const roleSchema = z
  .object({ role: z.enum(["owner", "member", "viewer"]) })
  .strict();

/** PATCH /api/v1/finances/accounts/{id}/members/{memberId} — owner changes a role. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> },
) {
  const { id, memberId } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: roleSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { role: "owner" | "member" | "viewer" };
      return json({
        member: await changeMemberRole(finances, callerId(ctx.caller), id, memberId, body.role),
      });
    },
  );
}

/** DELETE /api/v1/finances/accounts/{id}/members/{memberId} — owner removes a member. */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> },
) {
  const { id, memberId } = await params;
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
      await removeMember(finances, callerId(ctx.caller), id, memberId);
      return new Response(null, { status: 204 });
    },
  );
}
