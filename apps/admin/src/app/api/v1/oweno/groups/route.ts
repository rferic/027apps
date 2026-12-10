import { withDoor } from "@027apps/core/api/door.js";
import { createGroupSchema } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { createGroupView, listGroupViews } from "@/lib/owe-no-operations";

/** GET /api/v1/oweno/groups — the groups this caller belongs to. */
export async function GET(req: Request) {
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["expenses:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) } },
    door,
    async (ctx) => json(await listGroupViews({ owe, userId: callerId(ctx.caller) })),
  );
}

/** POST /api/v1/oweno/groups — anyone with the module creates a group. */
export async function POST(req: Request) {
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: createGroupSchema,
      rateLimit: { identity: "user", limit: 60, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { name: string; currency: string; locale?: string };
      return {
        status: 201,
        body: json(await createGroupView({ owe, userId: callerId(ctx.caller) }, body)),
      };
    },
  );
}
