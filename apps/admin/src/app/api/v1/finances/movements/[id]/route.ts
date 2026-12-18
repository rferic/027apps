import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { correctMovement, movementCorrectionSchema } from "@027apps/finances/movements.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

/** PATCH /api/v1/finances/movements/{id} — audited classification correction. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: movementCorrectionSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const movement = await correctMovement(finances, callerId(ctx.caller), id, ctx.body, {
        idempotencyKey,
      });
      return noStoreJson({ movement });
    },
  );
}
