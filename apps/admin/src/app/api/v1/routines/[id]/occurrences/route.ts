import { occurrencesRangeQuerySchema } from "@027apps/routines/schemas/routines.js";
import { handleRoutines, json, parseRoutinesQuery } from "@/lib/routines";
import { routineOccurrencesCase } from "@/lib/routines-cases";

/** GET /api/v1/routines/{id}/occurrences?from&to — materialised takes in a date range. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    { ids: { id }, scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ cases, userId }) => {
      const query = parseRoutinesQuery(occurrencesRangeQuerySchema, req);
      return json(await routineOccurrencesCase(cases, userId, id, query));
    },
  );
}
