import { updateEventSchema } from "@027apps/dates/domain/schemas.js";
import type { UpdateEventData } from "@027apps/dates/service.js";
import { handleEvents, json } from "@/lib/dates";
import { deleteEventCase, getEventCase, updateEventCase } from "@/lib/dates-cases";

/** GET /api/v1/dates/{id} — the event detail if the caller is audience. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleEvents(
    req,
    { ids: { id }, scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ events, userId }) => json(await getEventCase({ events }, userId, id)),
  );
}

/** PATCH /api/v1/dates/{id} — any audience edits; a source date is refused (409 source_managed). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleEvents(
    req,
    {
      ids: { id },
      scopes: ["dates:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: updateEventSchema,
    },
    async ({ events, userId, ctx }) => {
      const result = await updateEventCase(
        { events },
        {
          userId,
          eventId: id,
          body: ctx.body as UpdateEventData,
          idempotencyKey: req.headers.get("idempotency-key"),
        },
      );
      return json(result);
    },
  );
}

/** DELETE /api/v1/dates/{id} — any audience archives it, or dismisses a source projection. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleEvents(
    req,
    { ids: { id }, scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 60 } },
    async ({ events, userId }) => {
      await deleteEventCase(
        { events },
        { userId, eventId: id, idempotencyKey: req.headers.get("idempotency-key") },
      );
      return { status: 204, body: null };
    },
  );
}
