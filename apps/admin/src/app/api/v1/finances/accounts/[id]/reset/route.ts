import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { resetAccountData } from "@027apps/finances/accounts.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const resetSchema = z
  .object({ confirm_name: z.string().trim().min(1).max(80) })
  .strict();

/** POST /api/v1/finances/accounts/{id}/reset — owner clears imported data of a group. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: resetSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const body = ctx.body as { confirm_name: string };
      const result = await resetAccountData(
        finances,
        callerId(ctx.caller),
        id,
        { confirmName: body.confirm_name },
        { idempotencyKey },
      );
      return json(result);
    },
  );
}
