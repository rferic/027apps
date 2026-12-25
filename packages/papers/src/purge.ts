import {
  EventLinkError,
  resolveEventLinkPort as defaultResolveEventLinkPort,
  type EventLinkPort,
} from "@027apps/core/api/event-links.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { Caller } from "@027apps/core/api/types.js";
import { documentEventSource } from "./event-bridge.js";

/**
 * Papers data cleanup for the Core user purge (D16 / F-04, option B).
 *
 * `purgeUser` deletes `auth.users`, so every FK from `module_papers` to
 * `profiles` would only null its reference and leave the documents, numbers,
 * renewals and event links behind. This hook runs inside the purge transaction
 * (Core `UsersDeps.prePurge`, before `auth.users` is deleted) and physically
 * deletes the purged user's Papers data.
 *
 * Ownership in the owner-only model is `papers.owner_id`. Rows an old
 * migration left with `owner_id is null` are removed only when the purged user
 * is their `created_by` (they belong to nobody else). Another user's rows are
 * never deleted even when the purged user created or updated them: Core's
 * purge contract nulls their attribution through the existing `on delete set
 * null` foreign keys.
 *
 * Linked Dates projections are removed through the Core `EventLinkPort`, the
 * same operation `deleteDocument` uses: `remove(source)` deletes the source
 * event and frees its source terna, so no Dates event keeps pointing at a
 * deleted paper. Dismissing would keep the source row and its terna, which is
 * why purge uses `remove` instead. Events owned by other users are untouched,
 * even when the purged user was one of their participants (the participant
 * row's `user_id` is nulled by its FK, as before).
 *
 * A linked paper is never deleted while its projection cannot be reached or
 * removed: if the Dates port is unavailable or `remove` fails the hook throws
 * and the whole purge transaction rolls back. A pending removal left behind
 * would have no owner left to drain it and would keep pointing at a deleted
 * paper.
 */

/** Caller used when the host does not provide the purging administrator. */
const PURGE_SYSTEM_CALLER: Caller = {
  kind: "service",
  keyId: "00000000-0000-0000-0000-000000000000",
  scopes: [],
  roleCap: "super_admin",
};

export type PurgeEventLinkPortResolver = (options: {
  caller: Caller;
  db: QueryClient;
}) => Promise<EventLinkPort>;

export interface PurgeUserPapersOptions {
  /**
   * Caller used to resolve the copy of the optional Dates event port. The
   * host passes the administrator running the purge; tests and background
   * callers can inject one. Defaults to a service caller with `super_admin`
   * capability, which has access to an active Dates module.
   */
  caller?: Caller;
  /**
   * Resolves the Dates port. The host must pass `resolveHostEventLinkPort` so
   * the Dates adapter is registered in the current serverless module instance;
   * tests inject an in-memory or spy port.
   */
  resolveEventLinkPort?: PurgeEventLinkPortResolver;
}

export interface PurgeUserPapersResult {
  /** Documents deleted (active and archived); their numbers and renewals cascade. */
  documents_deleted: number;
  /** Event link rows deleted after their Dates projections were removed. */
  links_deleted: number;
}

const OWNED_PAPERS = `select d.id
  from module_papers.papers d
 where d.owner_id = $1
    or (d.owner_id is null and d.created_by = $1)`;

/**
 * Deletes the purged user's Papers data and resolves its Dates projections.
 * Runs on the purge transaction's `db`; never opens a transaction of its own.
 */
export async function purgeUserPapers(
  db: QueryClient,
  userId: string,
  options: PurgeUserPapersOptions = {},
): Promise<PurgeUserPapersResult> {
  const { rows: linkRows } = await db.query(
    `select l.id, l.record_id
       from module_papers.paper_event_links l
      where l.document_id in (${OWNED_PAPERS})
         or (l.document_id is null
             and (l.created_by = $1
                  or l.record_id in (${OWNED_PAPERS})))
      order by l.record_id, l.id`,
    [userId],
  );
  const links = linkRows.map((row) => ({
    id: String(row.id),
    recordId: String(row.record_id),
  }));

  if (links.length > 0) {
    const caller = options.caller ?? PURGE_SYSTEM_CALLER;
    const resolver = options.resolveEventLinkPort ?? defaultResolveEventLinkPort;
    const port = await resolver({ caller, db });
    let available = false;
    try {
      available = (await port.available()) === true;
    } catch {
      available = false;
    }
    if (!available) throw new EventLinkError("unavailable");
    for (const link of links) {
      await port.remove(documentEventSource(link.recordId));
    }
  }

  let linksDeleted = 0;
  if (links.length > 0) {
    const { rows: deletedLinks } = await db.query(
      `delete from module_papers.paper_event_links
        where id = any($1::uuid[])
        returning id`,
      [links.map((link) => link.id)],
    );
    linksDeleted = deletedLinks.length;
  }

  const { rows: deletedPapers } = await db.query(
    `delete from module_papers.papers
      where owner_id = $1
         or (owner_id is null and created_by = $1)
      returning id`,
    [userId],
  );

  return {
    documents_deleted: deletedPapers.length,
    links_deleted: linksDeleted,
  };
}
