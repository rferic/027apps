import { addMemberSchema } from "@027apps/todo/domain/schemas.js";
import { handle } from "@/lib/todo";
import { addMemberCase, listMembersCase } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups/{id}/members */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => listMembersCase({ todo, caller }, { group_id: id }),
  );
}

/** POST /api/v1/notnow/groups/{id}/members — the owner adds somebody. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 30 }, schema: addMemberSchema },
    ({ todo, caller, ctx }) => {
      const { user_id } = ctx.body as { user_id: string };
      return addMemberCase({ todo, caller }, { group_id: id, user_id });
    },
  );
}
