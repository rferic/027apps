import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { inviteMember, listMembers } from "@027apps/finanzas/service.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const inviteSchema = z
  .object({
    email: z.string().trim().email().max(320),
    role: z.enum(["owner", "member", "viewer"]).optional(),
  })
  .strict();

/** GET /api/v1/finances/accounts/{id}/members — members and roles. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const allowNonMember =
        ctx.caller.kind === "session" &&
        (ctx.caller.role === "admin" || ctx.caller.role === "super_admin");
      const members = allowNonMember
        ? await listMembers(finanzas, callerId(ctx.caller), id, { allowNonMember: true })
        : await listMembers(finanzas, callerId(ctx.caller), id);
      return json({ members });
    },
  );
}

/** POST /api/v1/finances/accounts/{id}/members — owner adds a person by email. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      schema: inviteSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { email: string; role?: "owner" | "member" | "viewer" };
      return json(await inviteMember(finanzas, callerId(ctx.caller), id, body));
    },
  );
}
