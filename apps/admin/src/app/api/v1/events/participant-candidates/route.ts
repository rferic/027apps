import { participantCandidatesQuerySchema } from "@027apps/events/domain/schemas.js";
import { handleEvents, json, parseEventsQuery } from "@/lib/events";
import { participantCandidatesCase } from "@/lib/events-cases";

/**
 * GET /api/v1/events/participant-candidates?q=… — people with access to the
 * events module for the participant selector, read from the grants in TS.
 */
export async function GET(req: Request) {
  return handleEvents(
    req,
    { scopes: ["events:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ events }) => {
      const query = parseEventsQuery(participantCandidatesQuerySchema, req);
      return json(await participantCandidatesCase({ events }, query));
    },
  );
}
