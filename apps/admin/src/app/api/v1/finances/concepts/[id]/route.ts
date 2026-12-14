import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { setConceptPatternVariable } from "@027apps/finanzas/concepts.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const updateConceptSchema = z
  .object({
    category_variable: z.boolean(),
    reason: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

/** PATCH /api/v1/finances/concepts/{id} — toggle a concept's category_variable flag. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      schema: updateConceptSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { category_variable: boolean; reason?: string };
      return json({
        concept: await setConceptPatternVariable(finanzas, callerId(ctx.caller), id, body),
      });
    },
  );
}
