import { withDoor } from "@027apps/core/api/door.js";
import { categoryNameSchema } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { createCategoryView, listCategoriesView } from "@/lib/owe-no-operations";

/** GET /api/v1/oweno/groups/{id}/categories — names for the movement form. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["expenses:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) } },
    door,
    async (ctx) => json(await listCategoriesView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}

/** POST /api/v1/oweno/groups/{id}/categories — any active member files one. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: categoryNameSchema,
      rateLimit: { identity: "user", limit: 60, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { name: string };
      return {
        status: 201,
        body: json(await createCategoryView({ owe, userId: callerId(ctx.caller) }, id, body.name)),
      };
    },
  );
}
