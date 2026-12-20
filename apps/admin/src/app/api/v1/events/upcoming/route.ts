import { upcomingEventsQuerySchema } from "@027apps/events/domain/schemas.js";
import { handleEvents, json, parseEventsQuery } from "@/lib/events";
import { upcomingEventsCase } from "@/lib/events-cases";

/** GET /api/v1/events/upcoming?days — the caller's events starting in the next N days. */
export async function GET(req: Request) {
  return handleEvents(
    req,
    { scopes: ["events:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ events, userId }) => {
      const query = parseEventsQuery(upcomingEventsQuerySchema, req);
      return json(await upcomingEventsCase({ events }, userId, query));
    },
  );
}
