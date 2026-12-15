import { DomainError } from "@027apps/core/errors.js";
import { withDoor } from "@027apps/core/api/door.js";
import { listConceptPatterns } from "@027apps/finanzas/concepts.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

/** GET /api/v1/finances/concepts — concept dictionary with its category_variable flag. */
export async function GET(req: Request) {
  const { door, auth, finanzas } = await finanzasDeps();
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
      const raw = ctx.searchParams.get("category_variable");
      let categoryVariable: boolean | null = null;
      if (raw !== null) {
        if (raw === "true") categoryVariable = true;
        else if (raw === "false") categoryVariable = false;
        else {
          throw new DomainError("validation_failed", "category_variable must be true or false");
        }
      }
      const concepts = await listConceptPatterns(finanzas, { categoryVariable });
      return json({ concepts });
    },
  );
}
