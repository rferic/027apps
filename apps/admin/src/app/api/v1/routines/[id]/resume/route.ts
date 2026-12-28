import { handleRoutines, json } from "@/lib/routines";
import { resumeRoutineCase } from "@/lib/routines-cases";

/** POST /api/v1/routines/{id}/resume — resume the routine for every participant. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    { ids: { id }, scopes: ["routines:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ cases, userId }) =>
      json(
        await resumeRoutineCase(cases, {
          userId,
          routineId: id,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      ),
  );
}
