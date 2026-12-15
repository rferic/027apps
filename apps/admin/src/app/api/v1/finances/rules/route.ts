import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { listRules } from "@027apps/finanzas/rules-admin.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const listQuerySchema = z.object({ account_id: z.uuid().optional() }).strict();

/** GET /api/v1/finances/rules — rules visible to the caller, optional account filter. */
export async function GET(req: Request) {
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const raw = Object.fromEntries(ctx.searchParams);
      const parsed = listQuerySchema.safeParse(raw);
      if (!parsed.success) {
        throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
      }
      const rules = await listRules(finanzas, callerId(ctx.caller), {
        accountId: parsed.data.account_id ?? null,
      });
      return json({ rules });
    },
  );
}
