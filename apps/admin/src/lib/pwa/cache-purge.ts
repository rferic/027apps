/**
 * The cache never stores a document or a payload, so a stale page cannot be
 * served offline. This module is the second half of that rule: the whole
 * origin's cache storage is dropped when the session ends or the signed-in
 * user changes, so a previous member's shell cannot outlive the logout. It
 * also clears the previous user's persisted financial data (IndexedDB
 * statement bytes and the localStorage review draft), which Cache Storage
 * alone would leave behind (F-05).
 */

import {
  clearFinancesExtractionJobsForUser,
} from "@/components/finances/extraction-draft";
import { clearFinancesReviewDraftsForUser } from "@/components/finances/review-draft";

/** Where the identity of the last session that used this browser is kept. */
export const PWA_SESSION_STORAGE_KEY = "027apps.pwa.session-user";

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Drops the previous user's persisted financial drafts (statement bytes and
 * review state). Best-effort: it runs on the browser side, and a blocked
 * storage never keeps the purge from proceeding.
 */
async function clearFinancesForUser(userId: string): Promise<void> {
  try {
    await clearFinancesExtractionJobsForUser(userId);
  } catch {
    // IndexedDB unavailable: nothing to clear.
  }
  clearFinancesReviewDraftsForUser(userId);
}

/**
 * Empties the complete Cache Storage of the origin, not just the worker's own
 * cache: another version of the shell or a library cache could still hold a
 * rendered page. Also tells the active worker, which is the only actor that can
 * delete while it is serving a request.
 */
export async function purgePwaCaches(): Promise<void> {
  if (typeof caches !== "undefined") {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "PURGE_CACHES" });
  } catch {
    // No worker or no permission: the direct deletion above already ran.
  }
}

/**
 * Aligns the stored session identity with the one the server rendered. A
 * different user, or a signed-out visit (`userId === null`) that still carries
 * a previous identity, purges every cache and the previous user's financial
 * drafts before anything new is stored.
 */
export async function syncPwaSessionUser(userId: string | null): Promise<void> {
  const storage = browserStorage();
  const previous = storage?.getItem(PWA_SESSION_STORAGE_KEY) ?? null;

  if (userId === null) {
    if (previous !== null) {
      await purgePwaCaches();
      await clearFinancesForUser(previous);
      storage?.removeItem(PWA_SESSION_STORAGE_KEY);
    }
    return;
  }

  if (previous !== null && previous !== userId) {
    await purgePwaCaches();
    await clearFinancesForUser(previous);
  }
  storage?.setItem(PWA_SESSION_STORAGE_KEY, userId);
}
