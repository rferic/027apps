import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { completeExtraction } from "@027apps/finances/extraction/phases.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

const partSchema = z
  .object({
    index: z.number().int().min(0).max(1000),
    outcome: z.unknown(),
    part_token: z.string().min(1).max(8192),
  })
  .strict();

const completeSchema = z
  .object({
    plan_token: z.string().min(1).max(8192),
    parts: z.array(partSchema).min(1).max(100),
    baseline: z.unknown().optional(),
  })
  .strict();

/**
 * POST /api/v1/finances/extractions/complete — phase 3. Verifies the plan and
 * every part token, re-validates the outcomes, merges them in index order and
 * returns the same `StatementReview` JSON as `/extract`. Nothing is persisted.
 */
export async function POST(req: Request) {
  const { door, auth, finances, settingsEncryptionKey, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: completeSchema,
      rateLimit: {
        identity: "user",
        limit: 20,
        windowSeconds: 3600,
        bucket: "finances-extractions-complete",
        route: routeOf(req),
      },
    },
    door,
    async (ctx) => {
      const body = ctx.body as z.infer<typeof completeSchema>;
      const review = await completeExtraction(
        { db: finances.db, settingsEncryptionKey },
        {
          planToken: body.plan_token,
          parts: body.parts.map((part) => ({
            index: part.index,
            outcome: part.outcome,
            partToken: part.part_token,
          })),
          userId: callerId(ctx.caller),
          ...(body.baseline !== undefined ? { baseline: body.baseline } : {}),
        },
      );
      return noStoreJson(review);
    },
  );
}
