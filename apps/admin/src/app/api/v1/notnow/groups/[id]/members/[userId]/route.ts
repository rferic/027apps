import { handle } from "@/lib/todo";
import { removeMemberCase } from "@/lib/todo-cases";

/** DELETE /api/v1/notnow/groups/{id}/members/{userId} — frees their tasks. */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  const { id, userId } = await params;
  return handle(
    req,
    { ids: { id, userId }, scopes: ["groups:write"], rateLimit: { identity: "user", limit: 30 } },
    ({ todo, caller }) => removeMemberCase({ todo, caller }, { group_id: id, user_id: userId }),
  );
}
