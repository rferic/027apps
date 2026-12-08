import { withDoor } from "@027apps/core/api/door.js";
import { reorderGroupsSchema } from "@027apps/owe-no/domain/requests.js";
import { json, oweDeps } from "@/lib/owe-no";
import { reorderGroupsView } from "@/lib/owe-no-operations";

/**
 * PATCH /api/v1/owe-no/groups/order — the caller's own list, not the group's.
 * A static `order` segment wins over `groups/[id]` in the App Router.
 */
export async function PATCH(req: Request) {
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: reorderGroupsSchema,
      rateLimit: { identity: "user", limit: 30, bucket: "owe-group-order" },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { group_ids: string[] };
      return json(await reorderGroupsView({ owe, userId: callerId(ctx.caller) }, body.group_ids));
    },
  );
}
