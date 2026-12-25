import { createGoogleRuntime } from "@/lib/dates-google";
import { handleGoogleRoute, json } from "@/lib/dates-google-route";
import { listWritableGoogleCalendars } from "@027apps/dates/google/connection.js";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";

/** GET /api/v1/dates/google/calendars — the caller's writable Google calendars. */
export async function GET(req: Request) {
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read"], rateLimit: { identity: "user", limit: 60 } },
    async ({ db, encryption, userId }) => {
      const runtime = await createGoogleRuntime({ db, encryption });
      if (!runtime) throw new GoogleConnectionError("not_configured");
      return json({ calendars: await listWritableGoogleCalendars(runtime.deps, userId) });
    },
  );
}
