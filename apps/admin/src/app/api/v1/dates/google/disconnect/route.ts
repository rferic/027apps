import { runInTransaction } from "@/lib/api/door";
import { createGoogleRuntime, revokeStoredGoogleToken } from "@/lib/dates-google";
import { handleGoogleRoute, json } from "@/lib/dates-google-route";
import { disconnectGoogleCalendar } from "@027apps/dates/google/connection.js";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";

/** POST /api/v1/dates/google/disconnect — revokes at Google when possible and deletes the local connection. */
export async function POST(req: Request) {
  return handleGoogleRoute(
    req,
    { scopes: ["dates:read_write"], rateLimit: { identity: "user", limit: 20 } },
    async ({ db, encryption, userId }) => {
      const runtime = await createGoogleRuntime({
        db,
        encryption,
        withTransaction: runInTransaction,
      });
      if (!runtime) {
        const store = createPostgresGoogleStore({ db, withTransaction: runInTransaction });
        const existing = await store.loadConnectionByUser(userId);
        if (!existing) return json({ disconnected: false });
        await revokeStoredGoogleToken(store, encryption, userId);
        await store.deleteConnection(userId);
        return json({ disconnected: true });
      }
      return json(await disconnectGoogleCalendar(runtime.deps, userId));
    },
  );
}
