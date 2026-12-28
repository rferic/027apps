import { historyQuerySchema } from "@027apps/routines/schemas/routines.js";
import { handleRoutines, json, parseRoutinesQuery } from "@/lib/routines";
import { routineHistoryCase } from "@/lib/routines-cases";

/** GET /api/v1/routines/{id}/history?cursor&limit — audit history, newest first. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleRoutines(
    req,
    { ids: { id }, scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ cases, userId }) => {
      const query = parseRoutinesQuery(historyQuerySchema, req);
      return json(await routineHistoryCase(cases, userId, id, query));
    },
  );
}
