import { z } from "zod";
import { runInTransaction } from "@/lib/api/door";
import { createGoogleRuntime } from "@/lib/dates-google";
import { handleGoogleRoute, json } from "@/lib/dates-google-route";
import { selectGoogleCalendar } from "@027apps/dates/google/connection.js";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";

const selectSchema = z.object({ calendarId: z.string().trim().min(1).max(512) }).strict();

/** POST /api/v1/dates/google/calendar — selects the calendar to sync (changing it resets links). */
export async function POST(req: Request) {
  return handleGoogleRoute(
    req,
    {
      scopes: ["dates:read_write"],
      rateLimit: { identity: "user", limit: 30 },
      schema: selectSchema,
    },
    async ({ db, encryption, userId, ctx }) => {
      const body = ctx.body as { calendarId: string };
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      if (!runtime) throw new GoogleConnectionError("not_configured");
      const connection = await selectGoogleCalendar(runtime.deps, userId, body.calendarId);
      return json({ connection });
    },
  );
}
