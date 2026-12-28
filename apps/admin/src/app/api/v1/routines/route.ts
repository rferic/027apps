import { createRoutineSchema, listRoutinesQuerySchema } from "@027apps/routines/schemas/routines.js";
import type { CreateRoutineInput } from "@027apps/routines/service.js";
import { handleRoutines, json, parseRoutinesQuery } from "@/lib/routines";
import { createRoutineCase, listRoutinesCase } from "@/lib/routines-cases";

/** GET /api/v1/routines — the caller's routines (created or shared). */
export async function GET(req: Request) {
  return handleRoutines(
    req,
    { scopes: ["routines:read"], rateLimit: { identity: "user", limit: 120 } },
    async ({ cases, userId }) => {
      const query = parseRoutinesQuery(listRoutinesQuerySchema, req);
      return json(await listRoutinesCase(cases, userId, { includePaused: query.include_paused }));
    },
  );
}

/** POST /api/v1/routines — create a routine; the caller is its creator. */
export async function POST(req: Request) {
  return handleRoutines(
    req,
    {
      scopes: ["routines:read_write"],
      rateLimit: { identity: "user", limit: 60 },
      schema: createRoutineSchema,
    },
    async ({ cases, userId, ctx }) => {
      const result = await createRoutineCase(cases, {
        userId,
        body: ctx.body as CreateRoutineInput,
        idempotencyKey: req.headers.get("idempotency-key"),
      });
      return { status: 201, body: json(result) };
    },
  );
}
