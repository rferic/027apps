import { resolveOccurrenceSchema } from "@027apps/routines/schemas/routines.js";
import type { ResolveOccurrenceInput } from "@027apps/routines/service.js";
import { handleRoutines, json } from "@/lib/routines";
import { resolveOccurrenceCase } from "@/lib/routines-cases";

/** POST /api/v1/routines/{id}/occurrences/resolve — mark a take done or skipped for everyone. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    {
      ids: { id },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: resolveOccurrenceSchema,
    },
    async ({ cases, userId, ctx }) =>
      json(
        await resolveOccurrenceCase(cases, {
          userId,
          routineId: id,
          body: ctx.body as ResolveOccurrenceInput,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      ),
  );
}
