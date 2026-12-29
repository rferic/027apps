import { occurrenceActionSchema } from "@027apps/routines/schemas/routines.js";
import type { OccurrenceActionInput } from "@027apps/routines/service.js";
import { handleRoutines, json } from "@/lib/routines";
import { dismissOccurrenceCase } from "@/lib/routines-cases";

/** POST /api/v1/routines/{id}/occurrences/dismiss — personal dismiss of a pending take. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    {
      ids: { id },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: occurrenceActionSchema,
    },
    async ({ cases, userId, ctx }) =>
      json(
        await dismissOccurrenceCase(cases, {
          userId,
          routineId: id,
          body: ctx.body as OccurrenceActionInput,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      ),
  );
}
