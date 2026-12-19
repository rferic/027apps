import type { ReviewState } from "./review-state";

/**
 * Local draft of an in-progress statement review (PWA only). The signed
 * review token still expires server-side; this merely lets a long import be
 * resumed after leaving the screen, closing the tab or reloading, on the same
 * device. A draft is removed when the review is confirmed, discarded or its
 * token has expired. Nothing is sent to the server and no other storage
 * (cookies, URL, sessionStorage) is used.
 */

export const REVIEW_DRAFT_VERSION = 1;
const KEY_PREFIX = "027apps:finances-review-draft:";

interface StoredReviewDraft {
  version: number;
  savedAt: number;
  state: ReviewState;
}

function storage(): Storage | null {
  try {
    if (typeof globalThis === "undefined") return null;
    const candidate = (globalThis as { localStorage?: Storage }).localStorage;
    return candidate ?? null;
  } catch {
    return null;
  }
}

/** Storage key scoped to the signed-in user and the selected group. */
export function financesReviewDraftKey(userId: string, accountId: string): string {
  return `${KEY_PREFIX}${userId}:${accountId}`;
}

export function clearFinancesReviewDraft(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // A blocked or full storage never breaks the review.
  }
}

/** Removes every saved draft for a user (used when no key is active). */
export function clearFinancesReviewDraftsForUser(userId: string): void {
  const store = storage();
  if (!store) return;
  try {
    const prefix = `${KEY_PREFIX}${userId}:`;
    const keys: string[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const candidate = store.key(index);
      if (candidate !== null && candidate.startsWith(prefix)) keys.push(candidate);
    }
    for (const candidate of keys) store.removeItem(candidate);
  } catch {
    // Ignore unavailable storage.
  }
}

export function saveFinancesReviewDraft(key: string, state: ReviewState): void {
  const store = storage();
  if (!store) return;
  if (state.result !== null || state.status === "confirmed" || state.status === "submitting") {
    return;
  }
  const draft: StoredReviewDraft = {
    version: REVIEW_DRAFT_VERSION,
    savedAt: Date.now(),
    state: { ...state, status: "review", failure: null, result: null },
  };
  try {
    store.setItem(key, JSON.stringify(draft));
  } catch {
    // Quota or privacy mode: keep the in-memory review working.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDraft(raw: string | null, now: number): ReviewState | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== REVIEW_DRAFT_VERSION) return null;
  const state = parsed.state;
  if (!isRecord(state)) return null;
  const source = state.source;
  if (
    !isRecord(source) ||
    typeof source.account_id !== "string" ||
    typeof source.review_token !== "string" ||
    typeof source.token_expires_at !== "string" ||
    !Array.isArray(state.rows)
  ) {
    return null;
  }
  const expiresAt = Date.parse(source.token_expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  const step = state.step;
  if (step !== 1 && step !== 2 && step !== 3) return null;
  const filters = isRecord(state.filters) ? state.filters : { confidence: "all", identicalOnly: false };
  return {
    ...(state as unknown as ReviewState),
    filters: {
      confidence:
        filters.confidence === "high" || filters.confidence === "medium" || filters.confidence === "low"
          ? filters.confidence
          : "all",
      identicalOnly: filters.identicalOnly === true,
    },
    acknowledged: state.acknowledged === true,
    status: "review",
    failure: null,
    result: null,
    step,
    stepNotice: state.stepNotice === "blocked" ? "blocked" : null,
    individualConcepts: Array.isArray(state.individualConcepts)
      ? state.individualConcepts.filter((entry): entry is string => typeof entry === "string")
      : [],
  };
}

export function loadFinancesReviewDraft(key: string, now: number = Date.now()): ReviewState | null {
  const store = storage();
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  const state = parseDraft(raw, now);
  if (state === null) clearFinancesReviewDraft(key);
  return state;
}
