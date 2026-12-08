import { withDoor } from "@027apps/core/api/door.js";
import { renameGroupSchema } from "@027apps/owe-no/domain/requests.js";
import { json, oweDeps } from "@/lib/owe-no";
import { getGroupView, renameGroupView } from "@/lib/owe-no-operations";

/** GET /api/v1/owe-no/groups/{id} — the group and its members. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["expenses:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120 } },
    door,
    async (ctx) => json(await getGroupView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}

/** PATCH /api/v1/owe-no/groups/{id} — the creator renames it. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: renameGroupSchema,
      rateLimit: { identity: "user", limit: 30 },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { name: string };
      return json(await renameGroupView({ owe, userId: callerId(ctx.caller) }, id, body.name));
    },
  );
}
