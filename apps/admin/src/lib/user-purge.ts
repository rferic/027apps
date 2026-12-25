import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  purgeUserPapers,
  type PurgeEventLinkPortResolver,
} from "@027apps/papers/purge.js";
import { deleteGoogleConnectionRows } from "@/lib/dates-google";
import { resolveHostEventLinkPort } from "@/lib/module-ports";

/**
 * Module-owned rows removed inside the `DELETE /api/v1/users/{id}/purge`
 * transaction, while the user id still resolves and before `auth.users` is
 * deleted (F-04 / D16 option B).
 *
 * The order is fixed and observable: Google credentials and OAuth states
 * first, then Papers documents, numbers, renewals and event links (resolving
 * the linked Dates projections through the host port). Any failure rejects
 * the pre-purge hook and Core rolls the whole purge back.
 */
export interface PurgeUserModuleRowsDeps {
  db: QueryClient;
  /** Overrides the host Dates port resolver (tests). */
  resolveEventLinkPort?: PurgeEventLinkPortResolver;
  /** Caller used to resolve the Dates port (defaults to the service caller). */
  caller?: Caller;
}

export async function purgeUserModuleRows(
  deps: PurgeUserModuleRowsDeps,
  userId: string,
): Promise<void> {
  await deleteGoogleConnectionRows(deps.db, userId);
  await purgeUserPapers(deps.db, userId, {
    resolveEventLinkPort: deps.resolveEventLinkPort ?? resolveHostEventLinkPort,
    ...(deps.caller ? { caller: deps.caller } : {}),
  });
}
