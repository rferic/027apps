import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { archiveAccount } from "@027apps/finances/accounts.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

/** POST /api/v1/finances/accounts/{id}/archive — owner archives a shared account. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const account = await archiveAccount(finances, callerId(ctx.caller), id, {
        idempotencyKey,
      });
      return json({ account });
    },
  );
}
