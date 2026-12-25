import { purgeUserRoute } from "@027apps/core/users/api.js";
import { getInfra, withTransactionClient } from "@/lib/api/door";
import { revokeStoredGoogleToken } from "@/lib/dates-google";
import { purgeUserModuleRows } from "@/lib/user-purge";
import { createPostgresGoogleStore } from "@027apps/dates/google/store-postgres.js";

/** DELETE /api/v1/users/{id}/purge — irreversible physical deletion. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { deps, auth, settingsDeps } = await getInfra();
  // Best-effort Google token revocation before the transaction deletes the
  // connection (F-04): the revoke endpoint only needs the token itself.
  await revokeStoredGoogleToken(
    createPostgresGoogleStore({ db: settingsDeps.db }),
    settingsDeps.encryption,
    id,
  ).catch(() => undefined);
  return purgeUserRoute({
    door: deps,
    auth,
    users: {
      db: settingsDeps.db,
      withTransaction: withTransactionClient,
      // Module-owned cleanup inside the purge transaction, while the user id
      // still resolves and before `auth.users` is deleted (F-04 / D16 option B):
      // Google connection (cascades credentials) and OAuth states, then Papers
      // documents, numbers, renewals and event links with their Dates
      // projections. A failure rolls the purge back.
      prePurge: (txDb, userId) => purgeUserModuleRows({ db: txDb }, userId),
    },
  })(req, id);
}
