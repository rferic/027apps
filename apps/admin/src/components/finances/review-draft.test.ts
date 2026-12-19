import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearFinancesReviewDraft,
  financesReviewDraftKey,
  loadFinancesReviewDraft,
  saveFinancesReviewDraft,
} from "./review-draft";
import type { ReviewState } from "./review-state";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

function draftState(expires = "2099-01-01T00:00:00.000Z"): ReviewState {
  return {
    source: {
      account_id: "account-1",
      review_token: "token",
      token_expires_at: expires,
    },
    rows: [{ row_id: "r1", selected: true }],
    filters: { confidence: "low", identicalOnly: true },
    acknowledged: true,
    status: "error",
    failure: { code: "validation_failed", reason: "invalid_rows", requestId: null },
    result: null,
    step: 3,
    stepNotice: "blocked",
    individualConcepts: ["debit:bizum"],
  } as unknown as ReviewState;
}

let original: PropertyDescriptor | undefined;

beforeEach(() => {
  original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: memoryStorage(),
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("finances review draft", () => {
  it("saves and restores an unfinished review for the same user and group", () => {
    const key = financesReviewDraftKey("user-1", "account-1");
    saveFinancesReviewDraft(key, draftState());

    const restored = loadFinancesReviewDraft(key);
    expect(restored).not.toBeNull();
    expect(restored?.status).toBe("review");
    expect(restored?.failure).toBeNull();
    expect(restored?.step).toBe(3);
    expect(restored?.acknowledged).toBe(true);
    expect(restored?.filters).toEqual({ confidence: "low", identicalOnly: true });
    expect(restored?.individualConcepts).toEqual(["debit:bizum"]);
    expect(restored?.rows).toHaveLength(1);

    expect(loadFinancesReviewDraft(financesReviewDraftKey("user-2", "account-1"))).toBeNull();
  });

  it("drops and clears a draft whose signed review token has expired", () => {
    const key = financesReviewDraftKey("user-1", "account-1");
    saveFinancesReviewDraft(key, draftState("2026-11-09T10:00:00.000Z"));

    expect(loadFinancesReviewDraft(key, Date.parse("2026-11-09T09:59:59.000Z"))).not.toBeNull();
    expect(loadFinancesReviewDraft(key, Date.parse("2026-11-09T10:00:01.000Z"))).toBeNull();
    expect(loadFinancesReviewDraft(key, Date.parse("2026-11-09T09:00:00.000Z"))).toBeNull();
  });

  it("ignores corrupt drafts and clears them explicitly", () => {
    const key = financesReviewDraftKey("user-1", "account-1");
    globalThis.localStorage.setItem(key, "{broken");
    expect(loadFinancesReviewDraft(key)).toBeNull();
    expect(globalThis.localStorage.getItem(key)).toBeNull();

    saveFinancesReviewDraft(key, draftState());
    clearFinancesReviewDraft(key);
    expect(globalThis.localStorage.getItem(key)).toBeNull();
  });
});
