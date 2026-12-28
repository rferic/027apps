import { todayQuerySchema } from "@027apps/routines/schemas/routines.js";
import { handleRoutines, json, parseRoutinesQuery } from "@/lib/routines";
import { todayRoutinesCase } from "@/lib/routines-cases";

/** GET /api/v1/routines/today?date= — projected takes of the day with their state. */
export async function GET(req: Request) {
  return handleRoutines(
    req,
    { scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ cases, userId }) => {
      const query = parseRoutinesQuery(todayQuerySchema, req);
      return json(await todayRoutinesCase(cases, userId, query));
    },
  );
}
