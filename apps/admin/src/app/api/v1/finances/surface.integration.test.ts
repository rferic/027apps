import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { deriveReviewKey, signReviewToken } from "@027apps/finances/extraction/token.js";
import { POST as extractStatementRoute } from "./extract/route";
import { POST as confirmImportRoute } from "./imports/route";

/**
 * End-to-end route checks over the real Finances use cases (extraction and
 * confirmation), with only the infrastructure and database faked. These pin the
 * two error cases that are easy to lose in a route mock: a statement in an
 * unsupported format and an expired review token.
 */

const FIXTURES = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../../../../packages/finances/src/extraction/fixtures",
);
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ROW_ID = "55555555-5555-4555-8555-555555555555";
const MASTER_KEY = Buffer.alloc(32, 9).toString("base64");

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  writes: 0,
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: {
      db: {
        async query(sql: string) {
          if (!/^\s*select\b/i.test(sql)) {
            infra.writes += 1;
            throw new Error(`route test attempted a write: ${sql}`);
          }
          if (sql.includes("from public.settings")) return { rows: [] };
          if (sql.includes("from public.ai_connectors")) return { rows: [] };
          if (sql.includes("from module_finances.members")) return { rows: [{ role: "owner" }] };
          if (sql.includes("from module_finances.bank_accounts")) {
            return { rows: [{ id: BANK, currency: "EUR", import_profile: null }] };
          }
          if (sql.includes("from module_finances.rules")) return { rows: [] };
          if (sql.includes("from module_finances.concept_patterns")) return { rows: [] };
          if (sql.includes("from module_finances.movements")) return { rows: [] };
          throw new Error(`unexpected query: ${sql}`);
        },
      },
      encryption: null,
    },
  }),
  runInTransaction: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({ query: async () => ({ rows: [] }) }),
}));

function extractRequest(file: File, accountId = ACCOUNT, bankAccountId = BANK): Request {
  const form = new FormData();
  form.set("account_id", accountId);
  form.set("bank_account_id", bankAccountId);
  form.set("file", file);
  return new Request("http://localhost/api/v1/finances/extract", {
    method: "POST",
    body: form,
  });
}

beforeEach(() => {
  vi.stubEnv("SETTINGS_ENCRYPTION_KEY", MASTER_KEY);
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  infra.writes = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Finances extraction and confirmation routes (real use cases)", () => {
  it("extracts a CSV statement into a review and writes nothing", async () => {
    const bytes = readFileSync(resolve(FIXTURES, "sabadell.csv"));
    const response = await extractStatementRoute(
      extractRequest(new File([bytes], "sabadell.csv", { type: "text/csv" })),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      format: string;
      rows: unknown[];
      review_token: string;
      checksum_ok: boolean;
    };
    expect(body.format).toBe("csv");
    expect(body.rows).toHaveLength(3);
    expect(body.review_token.split(".")).toHaveLength(3);
    expect(body.checksum_ok).toBe(true);
    expect(infra.writes).toBe(0);
  });

  it("rejects a file that is not a supported format with the validation envelope", async () => {
    const legacyXls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    const response = await extractStatementRoute(
      extractRequest(
        new File([legacyXls], "extracto.xls", { type: "application/vnd.ms-excel" }),
      ),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "validation_failed",
        details: { reason: "unsupported_format" },
      },
    });
    expect(infra.writes).toBe(0);
  });

  it("rejects an expired review token on confirmation without writing", async () => {
    const key = deriveReviewKey(MASTER_KEY);
    expect(key).not.toBeNull();
    const issuedAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const signed = signReviewToken(
      {
        account_id: ACCOUNT,
        bank_account_id: BANK,
        user_id: session.userId,
        connector_id: null,
        model: null,
        prompt_version: null,
        period_start: "2026-11-01",
        period_end: "2026-11-30",
        currency: "EUR",
        checksum_ok: true,
        checksum_ack_required: false,
        row_count: 1,
      },
      key!,
      issuedAt,
    );
    const response = await confirmImportRoute(
      new Request("http://localhost/api/v1/finances/imports", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "idem-key-1234" },
        body: JSON.stringify({
          review_token: signed.token,
          rows: [
            {
              row_id: ROW_ID,
              occurred_on: "2026-11-03",
              amount_minor: -4250,
              concept: "COMPRA TARJETA MERCADONA",
              category_key: "food.groceries",
              nature: "one_off",
              recurring: "no",
              cost_type: "variable",
              beneficiary: "household",
              reimbursable: "no",
            },
          ],
        }),
      }),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { reason: "review_expired" } },
    });
    expect(infra.writes).toBe(0);
  });
});
