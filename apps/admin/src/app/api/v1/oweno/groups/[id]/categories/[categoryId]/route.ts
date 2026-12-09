import { withDoor } from "@027apps/core/api/door.js";
import { categoryUpdateSchema } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { updateCategoryView } from "@/lib/owe-no-operations";

/** PATCH /api/v1/oweno/groups/{id}/categories/{categoryId} — rename or archive. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; categoryId: string }> },
) {
  const { id, categoryId } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: categoryUpdateSchema,
      rateLimit: { identity: "user", limit: 60, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { name?: string; archived?: boolean };
      return json(
        await updateCategoryView({ owe, userId: callerId(ctx.caller) }, id, categoryId, body),
      );
    },
  );
}
