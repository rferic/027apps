import { updateGroupSchema } from "@027apps/todo/domain/schemas.js";
import { handle } from "@/lib/todo";
import { deleteGroupCase, getGroupCase, updateGroupCase, type GroupPatch } from "@/lib/todo-cases";

/** GET /api/v1/notnow/groups/{id} — the group and its members. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:read"], rateLimit: { identity: "user", limit: 120 } },
    ({ todo, caller }) => getGroupCase({ todo, caller }, { group_id: id }),
  );
}

/** PATCH /api/v1/notnow/groups/{id} — the owner renames it or configures power. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 30 }, schema: updateGroupSchema },
    ({ todo, caller, ctx }) =>
      updateGroupCase({ todo, caller }, { ...(ctx.body as GroupPatch), group_id: id }),
  );
}

/** DELETE /api/v1/notnow/groups/{id} — the owner drops a shared group. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(
    req,
    { ids: { id }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 10 } },
    ({ todo, caller }) => deleteGroupCase({ todo, caller }, { group_id: id }),
  );
}
