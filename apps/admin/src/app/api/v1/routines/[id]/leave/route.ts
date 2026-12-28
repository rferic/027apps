import { handleRoutines } from "@/lib/routines";
import { leaveRoutineCase } from "@/lib/routines-cases";

/** POST /api/v1/routines/{id}/leave — a participant leaves; the creator cannot. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    { ids: { id }, scopes: ["routines:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ cases, userId }) => {
      await leaveRoutineCase(cases, {
        userId,
        routineId: id,
        idempotencyKey: req.headers.get("idempotency-key"),
      });
      return { status: 204, body: null };
    },
  );
}
