import { updateRoutineSchema } from "@027apps/routines/schemas/routines.js";
import type { UpdateRoutineInput } from "@027apps/routines/service.js";
import { handleRoutines, json } from "@/lib/routines";
import { deleteRoutineCase, getRoutineCase, updateRoutineCase } from "@/lib/routines-cases";

/** GET /api/v1/routines/{id} — routine detail for a participant. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    { ids: { id }, scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ cases, userId }) => json(await getRoutineCase(cases, userId, id)),
  );
}

/** PATCH /api/v1/routines/{id} — any participant edits and reprojects the routine. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    {
      ids: { id },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: updateRoutineSchema,
    },
    async ({ cases, userId, ctx }) => {
      const result = await updateRoutineCase(cases, {
        userId,
        routineId: id,
        body: ctx.body as UpdateRoutineInput,
        idempotencyKey: req.headers.get("idempotency-key"),
      });
      return json(result);
    },
  );
}

/** DELETE /api/v1/routines/{id} — any participant deletes the routine for everyone. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    { ids: { id }, scopes: ["routines:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ cases, userId }) => {
      await deleteRoutineCase(cases, {
        userId,
        routineId: id,
        idempotencyKey: req.headers.get("idempotency-key"),
      });
      return { status: 204, body: null };
    },
  );
}
