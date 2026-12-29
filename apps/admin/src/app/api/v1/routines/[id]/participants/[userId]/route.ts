import { handleRoutines, json } from "@/lib/routines";
import { removeParticipantCase } from "@/lib/routines-cases";

/** DELETE /api/v1/routines/{id}/participants/{userId} — the creator removes a participant. */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  const { id, userId } = await params;
  return handleRoutines(
    req,
    {
      ids: { id, userId },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
    },
    async ({ cases, userId: callerId }) =>
      json(
        await removeParticipantCase(cases, {
          userId: callerId,
          routineId: id,
          targetUserId: userId,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      ),
  );
}
