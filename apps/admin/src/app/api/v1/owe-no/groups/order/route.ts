import { withDoor } from "@027apps/core/api/door.js";
import { reorderGroupsSchema } from "@027apps/owe-no/domain/requests.js";
import { reorderGroups } from "@027apps/owe-no/domain/service.js";
import { domainError, json, oweDeps } from "@/lib/owe-no";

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
      try {
        const body = ctx.body as { group_ids: string[] };
        return { groups: json(await reorderGroups(owe, callerId(ctx.caller), body.group_ids)) };
      } catch (error) {
        domainError(error);
      }
    },
  );
}
