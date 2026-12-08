import { reorderGroups } from "@027apps/todo/domain/groups.js";
import { reorderGroupsSchema } from "@027apps/todo/domain/schemas.js";
import { handle, json } from "@/lib/todo";

/**
 * PATCH /api/v1/notnow/groups/order — the caller's own list, not the group's.
 * A static `order` segment wins over `groups/[id]` in the App Router.
 */
export async function PATCH(req: Request) {
  return handle(
    req,
    {
      scopes: ["groups:write"],
      rateLimit: { identity: "user", limit: 30, bucket: "todo-group-order" },
      schema: reorderGroupsSchema,
    },
    async ({ todo, caller, ctx }) => {
      const body = ctx.body as { group_ids: string[] };
      return json({ groups: await reorderGroups(todo, caller, body.group_ids) });
    },
  );
}
