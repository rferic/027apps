import {
  deactivateUserRoute,
  updateUserRoute,
  userRoute,
} from "@027apps/core/users/api.js";
import { getInfra, withTransactionClient } from "@/lib/api/door";
import { revokeSessions } from "@/lib/session-revocation";
import { cleanupGoogleForDeactivatedUser } from "@/lib/dates-google";

/** GET/PATCH/DELETE /api/v1/users/{id} — detail, profile/role edits, soft delete. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { deps, auth, settingsDeps } = await getInfra();
  return userRoute({ door: deps, auth, users: { db: settingsDeps.db, withTransaction: withTransactionClient } })(req, id);
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { deps, auth, settingsDeps } = await getInfra();
  return updateUserRoute({ door: deps, auth, users: { db: settingsDeps.db, withTransaction: withTransactionClient } })(req, id);
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { deps, auth, settingsDeps } = await getInfra();
  return deactivateUserRoute({
    door: deps,
    auth,
    users: {
      db: settingsDeps.db,
      withTransaction: withTransactionClient,
      // Best-effort after the deactivation commits: drop refresh sessions and
      // revoke/delete the Google sync connection (F-01). The tick gate is the
      // real enforcement; this stops the credential lingering.
      onDeactivated: async (userId) => {
        await revokeSessions(settingsDeps.db)(userId).catch(() => undefined);
        await cleanupGoogleForDeactivatedUser(settingsDeps.db, settingsDeps.encryption, userId).catch(
          () => undefined,
        );
      },
    },
  })(req, id);
}
