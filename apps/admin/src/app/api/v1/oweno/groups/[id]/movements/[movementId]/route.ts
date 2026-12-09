import { withDoor } from "@027apps/core/api/door.js";
import { createMovementSchema } from "@027apps/owe-no/domain/requests.js";
import type { CreateMovementBody } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, oweDeps } from "@/lib/owe-no";
import { deleteMovementAction, updateMovementAction } from "@/lib/owe-no-operations";

/** PATCH /api/v1/oweno/groups/{id}/movements/{movementId} — author or creator. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; movementId: string }> },
) {
  const { id, movementId } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: createMovementSchema,
      rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as CreateMovementBody;
      await updateMovementAction(
        { owe, userId: callerId(ctx.caller) },
        id,
        movementId,
        body,
      );
      return { status: 204, body: null };
    },
  );
}

/** DELETE /api/v1/oweno/groups/{id}/movements/{movementId} — soft delete. */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; movementId: string }> },
) {
  const { id, movementId } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      await deleteMovementAction({ owe, userId: callerId(ctx.caller) }, id, movementId);
      return { status: 204, body: null };
    },
  );
}
