import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { assignOwner } from "@027apps/finances/accounts.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const assignOwnerSchema = z
  .object({ email: z.string().trim().email().max(320) })
  .strict();

/** POST /api/v1/finances/accounts/{id}/owner — super_admin assigns an owner to an orphaned account. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: assignOwnerSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const body = ctx.body as { email: string };
      const role = ctx.caller.kind === "session" ? ctx.caller.role : "";
      return json(
        await assignOwner(
          finances,
          { userId: callerId(ctx.caller), role },
          id,
          body,
          { idempotencyKey },
        ),
      );
    },
  );
}
