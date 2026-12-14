import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { changeMemberRole, removeMember } from "@027apps/finanzas/service.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const roleSchema = z
  .object({ role: z.enum(["owner", "member", "viewer"]) })
  .strict();

/** PATCH /api/v1/finances/accounts/{id}/members/{memberId} — owner changes a role. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> },
) {
  const { id, memberId } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      schema: roleSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { role: "owner" | "member" | "viewer" };
      return json({
        member: await changeMemberRole(finanzas, callerId(ctx.caller), id, memberId, body.role),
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
      await removeMember(finanzas, callerId(ctx.caller), id, memberId);
      return new Response(null, { status: 204 });
    },
  );
}
