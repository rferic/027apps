import { correctOccurrenceSchema } from "@027apps/routines/schemas/routines.js";
import type { CorrectOccurrenceInput } from "@027apps/routines/service.js";
import { handleRoutines, json } from "@/lib/routines";
import { correctOccurrenceCase } from "@/lib/routines-cases";

/** POST /api/v1/routines/{id}/occurrences/correct — audited correction of a closed take. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    {
      ids: { id },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: correctOccurrenceSchema,
    },
    async ({ cases, userId, ctx }) =>
      json(
        await correctOccurrenceCase(cases, {
          userId,
          routineId: id,
          body: ctx.body as CorrectOccurrenceInput,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      ),
  );
}
