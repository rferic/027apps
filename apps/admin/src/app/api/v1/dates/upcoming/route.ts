import { upcomingEventsQuerySchema } from "@027apps/dates/domain/schemas.js";
import { handleEvents, json, parseEventsQuery } from "@/lib/dates";
import { upcomingEventsCase } from "@/lib/dates-cases";

/** GET /api/v1/dates/upcoming?days — the caller's upcoming events (all future, or bounded by days). */
export async function GET(req: Request) {
  return handleEvents(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ events, userId }) => {
      const query = parseEventsQuery(upcomingEventsQuerySchema, req);
      return json(await upcomingEventsCase({ events }, userId, query));
    },
  );
}
