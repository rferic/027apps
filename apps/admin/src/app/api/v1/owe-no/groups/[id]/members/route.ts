import { withDoor } from "@027apps/core/api/door.js";
import { addMemberSchema } from "@027apps/owe-no/domain/requests.js";
import { json, oweDeps } from "@/lib/owe-no";
import { addMemberView, listMembersView } from "@/lib/owe-no-operations";

/** GET /api/v1/owe-no/groups/{id}/members — members of a group. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["expenses:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120 } },
    door,
    async (ctx) => json(await listMembersView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}

/** POST /api/v1/owe-no/groups/{id}/members — invite or add a fictitious member. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: addMemberSchema,
      rateLimit: { identity: "user", limit: 60 },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { display_name: string; invitee_id?: string };
      return {
        status: 201,
        body: json(await addMemberView({ owe, userId: callerId(ctx.caller) }, id, body)),
      };
    },
  );
}
