import { participantCandidatesQuerySchema } from "@027apps/routines/schemas/routines.js";
import { handleRoutines, json, parseRoutinesQuery } from "@/lib/routines";
import { participantCandidatesCase } from "@/lib/routines-cases";

/** GET /api/v1/routines/participant-candidates?q= — people with access to the module. */
export async function GET(req: Request) {
  return handleRoutines(
    req,
    { scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ cases, userId }) => {
      const query = parseRoutinesQuery(participantCandidatesQuerySchema, req);
      return json(await participantCandidatesCase(cases, userId, query));
    },
  );
}
