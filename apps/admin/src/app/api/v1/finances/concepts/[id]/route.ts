import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { setConceptPatternVariable } from "@027apps/finances/concepts.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const updateConceptSchema = z
  .object({
    category_variable: z.boolean(),
    reason: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

/** PATCH /api/v1/finances/concepts/{id} — toggle a concept's category_variable flag. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: updateConceptSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { category_variable: boolean; reason?: string };
      return json({
        concept: await setConceptPatternVariable(finances, callerId(ctx.caller), id, body),
      });
    },
  );
}
