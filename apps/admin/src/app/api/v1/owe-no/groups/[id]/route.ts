import { withDoor } from "@027apps/core/api/door.js";
import { renameGroupSchema } from "@027apps/owe-no/domain/requests.js";
import { listGroups, listMembers, renameGroup } from "@027apps/owe-no/domain/service.js";
import { domainError, json, oweDeps } from "@/lib/owe-no";
import { DomainError } from "@027apps/core/errors.js";

/** GET /api/v1/owe-no/groups/{id} — the group and its members. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["expenses:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120 } },
    door,
    async (ctx) => {
      const userId = callerId(ctx.caller);
      const group = (await listGroups(owe, userId)).find((candidate) => candidate.id === id);
      if (!group) throw new DomainError("not_found");
      return json({ group, members: await listMembers(owe, userId, id) });
    },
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
      try {
        const body = ctx.body as { name: string };
        return json({ group: await renameGroup(owe, callerId(ctx.caller), id, body.name) });
      } catch (error) {
        domainError(error);
      }
    },
  );
}
