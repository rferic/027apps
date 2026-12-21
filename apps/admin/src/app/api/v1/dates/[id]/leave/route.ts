import { handleEvents } from "@/lib/dates";
import { leaveEventCase } from "@/lib/dates-cases";

/**
 * POST /api/v1/dates/{id}/leave — a participant leaves. The creator cannot
 * leave (409 owner_cannot_leave); a non-participant gets 404.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleEvents(
    req,
    { ids: { id }, scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ events, userId }) => {
      await leaveEventCase(
        { events },
        { userId, eventId: id, idempotencyKey: req.headers.get("idempotency-key") },
      );
      return { status: 204, body: null };
    },
  );
}
