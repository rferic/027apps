import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { dedupeKey } from "../dedupe";
import { extractStatement, type ExtractionDeps } from "./service";
import { deriveReviewKey, verifyReviewToken } from "./token";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string): Uint8Array => readFileSync(resolve(FIXTURES, name));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "33333333-3333-4333-8333-111111111111";
const USER = "44444444-4444-4444-8444-111111111111";
const MASTER_KEY = Buffer.alloc(32, 9).toString("base64");
const NOW = new Date("2026-11-08T10:00:00.000Z");

type Statement = { sql: string; params: unknown[] };

function rule(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "55555555-5555-4555-8555-111111111111",
    account_id: ACCOUNT,
    bank_account_id: null,
    origin: "manual",
    pattern: "mercadona",
    match: "exact",
    amount_minor: null,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    active: true,
    precedence: 0,
    normalization_version: 1,
    hits: 0,
    last_hit_at: null,
    learned_from: null,
    created_by: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function fakeDb(options: {
  role?: string | null;
  rules?: Record<string, unknown>[];
  conceptPatterns?: Record<string, unknown>[];
  profile?: unknown;
  /** Existing stored movement counts keyed by dedupe key (sha256). */
  movements?: Record<string, number>;
} = {}): { db: QueryClient; statements: Statement[] } {
  const role = options.role === undefined ? "owner" : options.role;
  const statements: Statement[] = [];
  const db: QueryClient = {
    query: async (sql: string, params: unknown[] = []) => {
      statements.push({ sql, params });
      if (!/^\s*select\b/i.test(sql)) {
        throw new Error(`extraction attempted a write: ${sql}`);
      }
      if (sql.includes("from module_finances.members")) {
        return { rows: role ? [{ role }] : [] };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        return {
          rows: [{ id: BANK, currency: "EUR", import_profile: options.profile ?? null }],
        };
      }
      if (sql.includes("from module_finances.rules")) {
        return { rows: options.rules ?? [] };
      }
      if (sql.includes("from module_finances.concept_patterns")) {
        return { rows: options.conceptPatterns ?? [] };
      }
      if (sql.includes("from module_finances.movements")) {
        const counts = options.movements ?? {};
        const wanted = Array.isArray(params[1])
          ? (params[1] as string[]).map((key) => key.trim())
          : [];
        return {
          rows: wanted
            .filter((key) => (counts[key] ?? 0) > 0)
            .map((key) => ({ dedupe_key: key, total: counts[key] })),
        };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

function statementKey(input: {
  occurredOn: string;
  amountMinor: number;
  concept: string;
  bankAccountId?: string;
  accountId?: string;
}): string {
  return dedupeKey({
    account_id: input.accountId ?? ACCOUNT,
    bank_account_id: input.bankAccountId ?? BANK,
    occurred_on: input.occurredOn,
    amount_minor: input.amountMinor,
    concept: input.concept,
  });
}

function deps(db: QueryClient, overrides: Partial<ExtractionDeps> = {}): ExtractionDeps {
  return {
    db,
    now: () => NOW,
    settingsEncryptionKey: MASTER_KEY,
    ...overrides,
  };
}

const baseInput = {
  accountId: ACCOUNT,
  bankAccountId: BANK,
  userId: USER,
  file: { bytes: fixture("sabadell.csv"), name: "extracto.csv", mime: "text/csv" },
};

function domainError(run: () => Promise<unknown>): Promise<DomainError> {
  return run().then(
    () => {
      throw new Error("expected a DomainError");
    },
    (error: unknown) => {
      if (error instanceof DomainError) return error;
      throw error;
    },
  );
}

describe("statement extraction use case", () => {
  it("returns the review, applies rules and writes nothing", async () => {
    const { db, statements } = fakeDb({
      rules: [
        rule(),
        rule({
          id: "55555555-5555-4555-8555-222222222222",
          pattern: "seguro mapfre poliza",
          category_key: "home.insurance",
          nature: "subscription",
          cost_type: "fixed",
        }),
      ],
    });
    const review = await extractStatement(deps(db), baseInput);

    expect(review.rows).toHaveLength(3);
    expect(review.row_count).toBe(3);
    expect(review.period_start).toBe("2026-11-03");
    expect(review.period_end).toBe("2026-11-17");
    expect(review.currency).toBe("EUR");
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum_ok).toBe(true);
    expect(review.checksum_ack_required).toBe(false);
    expect(review.profile_detected).toBe(true);

    const [mercado, salary, insurance] = review.rows;
    expect(mercado).toMatchObject({
      occurred_on: "2026-11-03",
      amount_minor: -4250,
      direction: "debit",
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      normalized_concept: "mercadona",
      category_key: "food.groceries",
      nature: "one_off",
      confidence: "high",
      identical_in_batch: false,
      category_variable: false,
      model_estimate: null,
    });
    expect(salary).toMatchObject({
      occurred_on: "2026-11-05",
      amount_minor: 150000,
      direction: "credit",
      concept: "NÓMINA NOVIEMBRE",
      category_key: null,
      confidence: "medium",
      confidence_reasons: ["no_rule", "checksum_ok"],
    });
    expect(insurance).toMatchObject({
      category_key: "home.insurance",
      confidence: "high",
    });
    expect(new Set(review.rows.map((row) => row.row_id)).size).toBe(3);
    expect(mercado!.row_id).toMatch(/^[0-9a-f-]{36}$/);

    // The token carries metadata only, never concepts or amounts.
    const parts = review.review_token.split(".");
    const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    expect(payload).toMatchObject({
      account_id: ACCOUNT,
      bank_account_id: BANK,
      user_id: USER,
      period_start: "2026-11-03",
      period_end: "2026-11-17",
      currency: "EUR",
      checksum_ok: true,
      checksum_ack_required: false,
      row_count: 3,
    });
    expect(JSON.stringify(payload)).not.toContain("MERCADONA");
    expect(JSON.stringify(payload)).not.toContain("4250");
    expect(review.token_expires_at).toBe("2026-11-08T12:00:00.000Z");
    expect(
      verifyReviewToken(review.review_token, deriveReviewKey(MASTER_KEY)!, {
        now: NOW,
        expected: { account_id: ACCOUNT, bank_account_id: BANK, user_id: USER },
      }),
    ).toMatchObject({ row_count: 3 });

    // Only reads: no ai_usage, no movements, no imports, no rules written.
    expect(statements.length).toBeGreaterThan(0);
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
  });

  it("marks identical rows inside the batch and keeps both", async () => {
    const { db } = fakeDb();
    const review = await extractStatement(deps(db), {
      ...baseInput,
      file: { bytes: fixture("duplicate-rows.csv"), name: "duplicados.csv", mime: "text/csv" },
    });

    expect(review.rows).toHaveLength(2);
    expect(review.rows.every((row) => row.identical_in_batch)).toBe(true);
    expect(review.rows.map((row) => row.occurrence)).toEqual([1, 2]);
    expect(review.rows.every((row) => row.category_variable === false)).toBe(true);
    expect(review.rows[0]!.row_id).not.toBe(review.rows[1]!.row_id);
    expect(review.checksum.status).toBe("unverifiable");
    expect(review.checksum_ack_required).toBe(true);
    expect(review.already_imported_count).toBe(0);
    expect(review.already_imported_all).toBe(false);
  });

  it("excludes movements that already exist and counts them", async () => {
    const mercadoKey = statementKey({
      occurredOn: "2026-11-03",
      amountMinor: -4250,
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
    });
    const { db, statements } = fakeDb({ movements: { [mercadoKey]: 1 } });
    const review = await extractStatement(deps(db), baseInput);

    expect(review.rows.map((row) => row.concept)).toEqual([
      "NÓMINA NOVIEMBRE",
      "ADEUDO SEGURO MAPFRE POLIZA 88213",
    ]);
    expect(review.rows.map((row) => row.occurrence)).toEqual([1, 1]);
    expect(review.row_count).toBe(2);
    expect(review.already_imported_count).toBe(1);
    expect(review.already_imported_all).toBe(false);
    // Checksum still describes the full parsed statement.
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum_ok).toBe(true);
    const movementQuery = statements.find((statement) =>
      statement.sql.includes("from module_finances.movements"),
    );
    expect(movementQuery?.params[0]).toBe(BANK);
    expect(movementQuery?.params[1]).toContain(mercadoKey);

    const token = verifyReviewToken(review.review_token, deriveReviewKey(MASTER_KEY)!, {
      now: NOW,
    });
    expect(token.row_count).toBe(2);
  });

  it("keeps the new identical row when the database already has one of the pair", async () => {
    const cafeKey = statementKey({
      occurredOn: "2026-11-03",
      amountMinor: -350,
      concept: "CAFE CENTRAL",
    });
    const { db } = fakeDb({ movements: { [cafeKey]: 1 } });
    const review = await extractStatement(deps(db), {
      ...baseInput,
      file: { bytes: fixture("duplicate-rows.csv"), name: "duplicados.csv", mime: "text/csv" },
    });

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]).toMatchObject({
      concept: "CAFE CENTRAL",
      occurrence: 2,
      identical_in_batch: false,
    });
    expect(review.already_imported_count).toBe(1);
    expect(review.already_imported_all).toBe(false);
    expect(review.row_count).toBe(1);
  });

  it("returns an all-already-imported review with no rows and a zero-row token", async () => {
    const { db, statements } = fakeDb({
      movements: {
        [statementKey({
          occurredOn: "2026-11-03",
          amountMinor: -4250,
          concept: "COMPRA TARJETA MERCADONA 03/11/2026",
        })]: 1,
        [statementKey({
          occurredOn: "2026-11-05",
          amountMinor: 150000,
          concept: "NÓMINA NOVIEMBRE",
        })]: 1,
        [statementKey({
          occurredOn: "2026-11-17",
          amountMinor: -12000,
          concept: "ADEUDO SEGURO MAPFRE POLIZA 88213",
        })]: 1,
      },
    });
    const review = await extractStatement(deps(db), baseInput);

    expect(review.rows).toEqual([]);
    expect(review.row_count).toBe(0);
    expect(review.already_imported_count).toBe(3);
    expect(review.already_imported_all).toBe(true);
    expect(review.checksum.status).toBe("ok");
    const token = verifyReviewToken(review.review_token, deriveReviewKey(MASTER_KEY)!, {
      now: NOW,
    });
    expect(token.row_count).toBe(0);
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
  });

  it("does not treat another bank account or group as the same movement", async () => {
    const otherBankKey = statementKey({
      occurredOn: "2026-11-03",
      amountMinor: -4250,
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      bankAccountId: "33333333-3333-4333-8333-222222222222",
    });
    const otherAccountKey = statementKey({
      occurredOn: "2026-11-03",
      amountMinor: -4250,
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      accountId: "11111111-1111-4111-8111-222222222222",
    });
    const { db } = fakeDb({
      movements: { [otherBankKey]: 1, [otherAccountKey]: 1 },
    });
    const review = await extractStatement(deps(db), baseInput);

    expect(review.rows).toHaveLength(3);
    expect(review.already_imported_count).toBe(0);
    expect(review.already_imported_all).toBe(false);
  });

  it("flags a variable-category concept and never proposes high, even with an amount-anchored rule", async () => {
    const { db } = fakeDb({
      rules: [
        rule({
          pattern: "enviado a",
          amount_minor: -2500,
          category_key: "food.cafes",
        }),
      ],
      conceptPatterns: [
        {
          id: "55555555-5555-4555-8555-333333333333",
          pattern: "bizum",
          match: "prefix",
          category_variable: true,
          reason: "Generic bank pattern: the category is variable by default.",
          source: "seed",
          updated_by: null,
          created_at: "2026-12-14T10:00:00.000Z",
          updated_at: "2026-12-14T10:00:00.000Z",
        },
      ],
    });
    const csv = [
      "Saldo inicial;1.000,00",
      "Fecha;Concepto;Importe;Saldo",
      "17/11/2026;BIZUM ENVIADO A;-25,00;975,00",
      "Saldo final;975,00",
      "",
    ].join("\n");
    const review = await extractStatement(deps(db), {
      ...baseInput,
      file: { bytes: Buffer.from(csv, "utf8"), name: "bizum.csv" },
    });

    expect(review.rows[0]).toMatchObject({
      concept: "BIZUM ENVIADO A",
      category_key: "food.cafes",
      rule_source: "rule",
      confidence: "medium",
      category_variable: true,
    });
    expect(review.rows[0]!.confidence_reasons).toEqual([
      "rule_matched",
      "checksum_ok",
      "category_variable",
    ]);
  });

  it("keeps every row of a mismatched statement and marks it for acknowledgement", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const review = await extractStatement(deps(db), {
      ...baseInput,
      file: { bytes: fixture("broken-total.csv"), name: "roto.csv", mime: "text/csv" },
    });

    expect(review.rows).toHaveLength(2);
    expect(review.checksum.status).toBe("mismatch");
    expect(review.checksum_ok).toBe(false);
    expect(review.checksum_ack_required).toBe(true);
    expect(review.rows.every((row) => row.confidence === "low")).toBe(true);
    expect(review.rows[0]!.confidence_reasons).toContain("checksum_failed");
  });

  it("extracts an XLSX statement", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const review = await extractStatement(deps(db), {
      ...baseInput,
      file: { bytes: fixture("statement.xlsx"), name: "extracto.xlsx" },
    });

    expect(review.format).toBe("xlsx");
    expect(review.rows).toHaveLength(2);
    expect(review.rows[0]).toMatchObject({ category_key: "food.groceries", confidence: "high" });
    expect(review.rows[1]).toMatchObject({ category_key: null, confidence: "medium" });
    expect(review.checksum.status).toBe("ok");
  });

  it("fails an unknown layout without half a list", async () => {
    const { db, statements } = fakeDb();
    const error = await domainError(() =>
      extractStatement(deps(db), {
        ...baseInput,
        file: { bytes: fixture("unknown-layout.csv"), name: "raro.csv" },
      }),
    );

    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "parser_error" });
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
  });

  it("refuses a viewer and a stranger", async () => {
    const viewer = fakeDb({ role: "viewer" });
    expect((await domainError(() => extractStatement(deps(viewer.db), baseInput))).code).toBe(
      "forbidden",
    );

    const stranger = fakeDb({ role: null });
    expect((await domainError(() => extractStatement(deps(stranger.db), baseInput))).code).toBe(
      "not_found",
    );
  });

  it("fails closed when the review signing key is missing", async () => {
    const { db } = fakeDb();
    const error = await domainError(() =>
      extractStatement(deps(db, { settingsEncryptionKey: undefined }), baseInput),
    );
    expect(error.code).toBe("internal");
    expect(error.details).toMatchObject({ reason: "review_token_unavailable" });
  });

  it("expires the review token after two hours", async () => {
    const { db } = fakeDb();
    const review = await extractStatement(deps(db), baseInput);
    const error = await domainError(async () =>
      verifyReviewToken(review.review_token, deriveReviewKey(MASTER_KEY)!, {
        now: new Date(NOW.getTime() + 2 * 60 * 60 * 1000 + 1000),
      }),
    );
    expect(error.details).toMatchObject({ reason: "review_expired" });
  });

  it("treats rows with the same date, amount and case-folded concept as identical", async () => {
    const { db } = fakeDb();
    const csv = "Fecha;Concepto;Importe\n03/11/2026;CAFE  CENTRAL;-3,50\n03/11/2026;cafe central;-3,50\n";
    const review = await extractStatement(deps(db), {
      ...baseInput,
      file: { bytes: Buffer.from(csv, "utf8"), name: "cafe.csv" },
    });
    expect(review.rows.map((row) => row.identical_in_batch)).toEqual([true, true]);
  });

  it("refuses a statement whose currency does not match the bank account", async () => {
    const { db } = fakeDb();
    const csv = "Fecha;Concepto;Importe;Moneda\n03/11/2026;CAFE;-3,50;USD\n";
    const error = await domainError(() =>
      extractStatement(deps(db), {
        ...baseInput,
        file: { bytes: Buffer.from(csv, "utf8"), name: "usd.csv" },
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "currency_mismatch", expected_currency: "EUR" });
  });

  it("normalises a contradictory subscription rule into recurring and fixed cost", async () => {
    const { db } = fakeDb({
      rules: [
        rule({
          pattern: "seguro mapfre poliza",
          category_key: "home.insurance",
          nature: "subscription",
          recurring: "no",
          cost_type: "variable",
        }),
      ],
    });
    const review = await extractStatement(deps(db), baseInput);
    const insurance = review.rows.find((row) => row.category_key === "home.insurance");
    expect(insurance).toMatchObject({
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
    });
  });

  it("refuses a statement with no movements", async () => {
    const { db } = fakeDb();
    const error = await domainError(() =>
      extractStatement(deps(db), {
        ...baseInput,
        file: { bytes: Buffer.from("Fecha;Concepto;Importe\n", "utf8"), name: "vacio.csv" },
      }),
    );
    expect(error.details).toMatchObject({ reason: "no_movements" });
  });
});
