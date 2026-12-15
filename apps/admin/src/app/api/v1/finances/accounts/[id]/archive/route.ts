import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { archiveAccount } from "@027apps/finanzas/accounts.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

/** POST /api/v1/finances/accounts/{id}/archive — owner archives a shared account. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const account = await archiveAccount(finanzas, callerId(ctx.caller), id, {
        idempotencyKey,
      });
      return json({ account });
    },
  );
}
