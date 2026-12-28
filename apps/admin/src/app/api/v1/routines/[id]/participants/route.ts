import { addParticipantSchema } from "@027apps/routines/schemas/routines.js";
import { handleRoutines, json } from "@/lib/routines";
import { addParticipantCase } from "@/lib/routines-cases";

/** POST /api/v1/routines/{id}/participants — the creator adds a person with module access. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    {
      ids: { id },
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: addParticipantSchema,
    },
    async ({ cases, userId, ctx }) => {
      const body = ctx.body as { user_id: string };
      return json(
        await addParticipantCase(cases, {
          userId,
          routineId: id,
          targetUserId: body.user_id,
          idempotencyKey: req.headers.get("idempotency-key"),
        }),
      );
    },
  );
}
