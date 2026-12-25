import { participantCandidatesQuerySchema } from "@027apps/dates/domain/schemas.js";
import { handleEvents, json, parseEventsQuery } from "@/lib/dates";
import { participantCandidatesCase } from "@/lib/dates-cases";

/**
 * GET /api/v1/dates/participant-candidates?q=… — people with access to the
 * dates module for the participant selector, read from the grants in TS.
 */
export async function GET(req: Request) {
  return handleEvents(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ events }) => {
      const query = parseEventsQuery(participantCandidatesQuerySchema, req);
      return json(await participantCandidatesCase({ events }, query));
    },
  );
}
