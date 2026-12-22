import { runInTransaction } from "@/lib/api/door";
import { createGoogleRuntime } from "@/lib/dates-google";
import { handleGoogleRoute, json } from "@/lib/dates-google-route";
import { getGoogleConnectionView } from "@027apps/dates/google/connection.js";
import { syncNowForUser } from "@027apps/dates/google/sync.js";
import { GoogleConnectionError } from "@027apps/dates/google/types.js";

/** POST /api/v1/dates/google/sync — runs the caller's sync now (busy when a tick holds the claim). */
export async function POST(req: Request) {
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 10 } },
    async ({ db, encryption, userId }) => {
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      if (!runtime) throw new GoogleConnectionError("not_configured");
      const result = await syncNowForUser(runtime.deps, userId);
      const connection = await getGoogleConnectionView(runtime.deps.store, userId);
      return json({ result, connection });
    },
  );
}
