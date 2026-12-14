import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import {
  REVIEW_TOKEN_TTL_SECONDS,
  deriveReviewKey,
  signReviewToken,
  verifyReviewToken,
  type ReviewTokenMetadata,
} from "./token.js";

const MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
const NOW = new Date("2026-11-08T10:00:00.000Z");
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";
const BANK = "33333333-3333-4333-8333-111111111111";
const USER = "44444444-4444-4444-8444-111111111111";

function metadata(overrides: Partial<ReviewTokenMetadata> = {}): ReviewTokenMetadata {
  return {
    account_id: ACCOUNT,
    bank_account_id: BANK,
    user_id: USER,
    connector_id: null,
    model: null,
    prompt_version: null,
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    checksum_ok: true,
    checksum_ack_required: false,
    row_count: 3,
    ...overrides,
  };
}

function domainError(run: () => unknown): DomainError {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error("expected a DomainError");
}

describe("review token", () => {
  it("derives a stable key from the master key and refuses an unusable one", () => {
    const first = deriveReviewKey(MASTER_KEY);
    const second = deriveReviewKey(MASTER_KEY);
    expect(first).not.toBeNull();
    expect(first!.equals(second!)).toBe(true);
    expect(first!.length).toBe(32);
    expect(deriveReviewKey("not-base64")).toBeNull();
    expect(deriveReviewKey(Buffer.alloc(16).toString("base64"))).toBeNull();
  });

  it("signs metadata only and expires in two hours", () => {
    const key = deriveReviewKey(MASTER_KEY)!;
    const signed = signReviewToken(metadata(), key, NOW);
    const parts = signed.token.split(".");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("v1");

    const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    expect(payload).toMatchObject({
      account_id: ACCOUNT,
      bank_account_id: BANK,
      user_id: USER,
      currency: "EUR",
      checksum_ok: true,
      checksum_ack_required: false,
      row_count: 3,
    });
    expect(payload.exp).toBe(Math.floor(NOW.getTime() / 1000) + REVIEW_TOKEN_TTL_SECONDS);
    expect(signed.expires_at).toBe("2026-11-08T12:00:00.000Z");
    expect(JSON.stringify(payload)).not.toContain("MERCADONA");
    expect(JSON.stringify(payload)).not.toContain("4250");
  });

  it("verifies the signature, expiry and binding", () => {
    const key = deriveReviewKey(MASTER_KEY)!;
    const signed = signReviewToken(metadata(), key, NOW);

    expect(
      verifyReviewToken(signed.token, key, {
        now: NOW,
        expected: { account_id: ACCOUNT, bank_account_id: BANK, user_id: USER },
      }),
    ).toMatchObject({ account_id: ACCOUNT, row_count: 3 });

    expect(
      domainError(() =>
        verifyReviewToken(signed.token, key, {
          now: new Date(NOW.getTime() + (REVIEW_TOKEN_TTL_SECONDS + 1) * 1000),
        }),
      ).details,
    ).toMatchObject({ reason: "review_expired" });

    expect(
      domainError(() =>
        verifyReviewToken(signed.token, key, {
          now: NOW,
          expected: { account_id: OTHER_ACCOUNT },
        }),
      ).details,
    ).toMatchObject({ reason: "forbidden" });

    expect(domainError(() => verifyReviewToken(`${signed.token}x`, key, { now: NOW })).details).toMatchObject({
      reason: "review_expired",
    });
  });
});
