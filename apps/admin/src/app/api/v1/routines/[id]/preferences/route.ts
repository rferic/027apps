import { preferencesSchema } from "@027apps/routines/schemas/routines.js";
import type { PreferencesInput } from "@027apps/routines/service.js";
import { handleRoutines, json } from "@/lib/routines";
import { setPreferencesCase } from "@/lib/routines-cases";

/** PUT /api/v1/routines/{id}/preferences — my alarm mode and courtesy push. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    {
      ids: { id },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: preferencesSchema,
    },
    async ({ cases, userId, ctx }) =>
      json(
        await setPreferencesCase(cases, {
          userId,
          routineId: id,
          body: ctx.body as PreferencesInput,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      ),
  );
}
