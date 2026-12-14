import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { correctMovement, movementCorrectionSchema } from "@027apps/finanzas/movements.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

/** PATCH /api/v1/finances/movements/{id} — audited classification correction. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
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
      const movement = await correctMovement(finanzas, callerId(ctx.caller), id, ctx.body, {
        idempotencyKey,
      });
      return json({ movement });
    },
  );
}
