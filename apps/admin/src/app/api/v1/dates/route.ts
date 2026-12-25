import { createEventSchema, listEventsQuerySchema } from "@027apps/dates/domain/schemas.js";
import type { CreateEventData } from "@027apps/dates/service.js";
import { handleEvents, json, parseEventsQuery } from "@/lib/dates";
import { createEventCase, listEventsCase } from "@/lib/dates-cases";

/** GET /api/v1/dates?from&to&kind — the caller's events occupying the range. */
export async function GET(req: Request) {
  return handleEvents(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ events, userId }) => {
      const query = parseEventsQuery(listEventsQuerySchema, req);
      return json(await listEventsCase({ events }, userId, query));
    },
  );
}

/** POST /api/v1/dates — anyone with the module creates an event; the caller is its creator. */
export async function POST(req: Request) {
  return handleEvents(
    req,
    {
      scopes: ["dates:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: createEventSchema,
    },
    async ({ events, userId, ctx }) => {
      const result = await createEventCase(
        { events },
        {
          userId,
          body: ctx.body as CreateEventData,
          idempotencyKey: req.headers.get("idempotency-key"),
        },
      );
      return { status: 201, body: json(result) };
    },
  );
}
