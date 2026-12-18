import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  createAiConnector,
  createInMemoryAiConnectorStore,
  type AiConnectorDeps,
} from "@027apps/core/ai/connectors.js";
import {
  createAiGateway,
  type AiModelSelection,
  type AiSelection,
  type AiTransport,
} from "@027apps/core/ai/gateway.js";
import { createInMemoryAiUsageStore } from "@027apps/core/ai/usage.js";
import { createSettingsEncryption } from "@027apps/core/crypto.js";
import { extractStatement, type ExtractionDeps } from "./service";
import { DETERMINISTIC_FALLBACK_WARNING } from "./tabular-ai";
import { extractXlsxText } from "./xlsx";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string): Uint8Array => readFileSync(resolve(FIXTURES, name));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "33333333-3333-4333-8333-111111111111";
const USER = "44444444-4444-4444-8444-111111111111";
const CONNECTOR = "66666666-6666-4666-8666-111111111111";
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
    category_key: "home.insurance",
    nature: "subscription",
    recurring: "yes",
    cost_type: "fixed",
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
  rules?: Record<string, unknown>[];
  conceptPatterns?: Record<string, unknown>[];
  profile?: unknown;
} = {}): { db: QueryClient; writes: Statement[] } {
  const writes: Statement[] = [];
  const db: QueryClient = {
    query: async (sql: string, params: unknown[] = []) => {
      const statement = { sql, params };
      if (!/^\s*select\b/i.test(sql)) {
        writes.push(statement);
        throw new Error(`extraction attempted a write: ${sql}`);
      }
      if (sql.includes("from module_finances.members")) return { rows: [{ role: "owner" }] };
      if (sql.includes("from module_finances.bank_accounts")) {
        return {
          rows: [{ id: BANK, currency: "EUR", import_profile: options.profile ?? null }],
        };
      }
      if (sql.includes("from module_finances.rules")) return { rows: options.rules ?? [] };
      if (sql.includes("from module_finances.concept_patterns")) {
        return { rows: options.conceptPatterns ?? [] };
      }
      if (sql.includes("from module_finances.movements")) {
        return { rows: [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, writes };
}

const SELECTED_MODEL: AiModelSelection = {
  connectorId: CONNECTOR,
  model: "gpt-4.1-mini",
  inputPriceMicrosPerMtok: 1_000_000,
  outputPriceMicrosPerMtok: 1_000_000,
  maxInputTokens: 8000,
  maxOutputTokens: 2000,
};

const SELECTION: AiSelection = { primary: SELECTED_MODEL, fallbacks: [] };

interface CompleteCall {
  moduleKey: string;
  operation: string;
  selection: AiSelection;
  system: string;
  user: string;
  jsonSchema: unknown;
  file?: { bytes: Uint8Array; mime: string; name: string } | null;
}

function fakeGateway(
  answer: unknown | ((input: CompleteCall) => unknown),
  options: { connectorId?: string; model?: string; fail?: () => Error } = {},
): {
  gateway: Required<Pick<ExtractionDeps, "gateway">>["gateway"];
  calls: CompleteCall[];
} {
  const calls: CompleteCall[] = [];
  const gateway = {
    complete: async (input: CompleteCall) => {
      calls.push(input);
      if (options.fail) throw options.fail();
      return {
        json: typeof answer === "function" ? answer(input) : answer,
        connectorId: options.connectorId ?? CONNECTOR,
        model: options.model ?? "gpt-4.1-mini",
        usage: { inputTokens: 500, outputTokens: 120, costMicros: 440 },
      };
    },
  };
  return { gateway, calls };
}

function deps(db: QueryClient, overrides: Partial<ExtractionDeps> = {}): ExtractionDeps {
  return {
    db,
    now: () => NOW,
    settingsEncryptionKey: MASTER_KEY,
    selection: SELECTION,
    ...overrides,
  };
}

function csvInput(name: string, bytes: Uint8Array = fixture("unknown-layout.csv")) {
  return {
    accountId: ACCOUNT,
    bankAccountId: BANK,
    userId: USER,
    file: { bytes, name, mime: "text/csv" },
  };
}

function xlsxInput() {
  return {
    accountId: ACCOUNT,
    bankAccountId: BANK,
    userId: USER,
    file: { bytes: fixture("statement.xlsx"), name: "extracto.xlsx" },
  };
}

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

const VALID_ANSWER = {
  statement: {
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    opening_balance_minor: 100000,
    closing_balance_minor: 103750,
    total_in_minor: 5000,
    total_out_minor: -1250,
    bank_name: "Banco",
    account_last4: "1234",
  },
  movements: [
    {
      occurred_on: "2026-11-02",
      amount_minor: -1250,
      balance_after_minor: 98750,
      concept: "PANADERIA",
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      model_estimate: 0.91,
    },
    {
      occurred_on: "2026-11-04",
      amount_minor: 5000,
      balance_after_minor: 103750,
      concept: "TRANSFERENCIA RECIBIDA",
      category_key: "not.a.real_key",
      nature: "transfer",
      recurring: "no",
      cost_type: "variable",
      model_estimate: null,
    },
  ],
  warnings: [],
};

function singleMovementAnswer(
  movementOverrides: Record<string, unknown> = {},
  statementOverrides: Record<string, unknown> = {},
) {
  return {
    statement: {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      currency: "EUR",
      opening_balance_minor: 100000,
      closing_balance_minor: 98750,
      total_in_minor: 0,
      total_out_minor: -1250,
      bank_name: "Banco",
      account_last4: "1234",
      ...statementOverrides,
    },
    movements: [
      {
        occurred_on: "2026-11-02",
        amount_minor: -1250,
        balance_after_minor: 98750,
        concept: "MCDONALDS",
        category_key: "food.restaurants",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        model_estimate: 0.95,
        ...movementOverrides,
      },
    ],
    warnings: [],
  };
}

function tokenPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  return JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as Record<string, unknown>;
}

describe("CSV/XLSX AI-first extraction", () => {
  it("interprets a CSV with unknown headers through the AI gateway first and keeps format csv", async () => {
    const { db, writes } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(VALID_ANSWER);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    expect(call.moduleKey).toBe("finances");
    expect(call.operation).toBe("extract_statement");
    expect(call.selection).toEqual(SELECTION);
    expect(call.file).toBeUndefined();
    expect(call.system).toMatch(/extractor/i);
    expect(call.system).toMatch(/any bank/i);
    expect(call.system).toMatch(/decimal comma or dot/i);
    expect(call.system).toMatch(/dd\/MM\/yyyy/i);
    expect(call.system).toMatch(/model_estimate/);
    expect(call.system).toMatch(/McDonald/i);
    expect(call.system).toMatch(/confidence/i);
    expect(call.user).toContain("alpha;beta;gamma");
    expect(call.user).toContain("food.groceries");
    expect(call.jsonSchema).toMatchObject({ type: "object" });

    expect(review.format).toBe("csv");
    expect(review.rows).toHaveLength(2);
    expect(review.row_count).toBe(2);
    expect(review.dropped_rows).toBe(0);
    expect(review.checksum.status).toBe("ok");
    expect(review.warnings).toEqual([]);
    expect(review.rows[0]).toMatchObject({
      occurred_on: "2026-11-02",
      amount_minor: -1250,
      direction: "debit",
      concept: "PANADERIA",
      category_key: "food.groceries",
      model_estimate: 0.91,
    });
    // Text statements keep the calculated confidence: no ocr penalty on AI CSV/XLSX.
    expect(review.rows[0]!.confidence).toBe("high");
    expect(review.rows[0]!.confidence_reasons).toEqual([
      "no_rule",
      "checksum_ok",
      "ai_estimate_high",
    ]);
    expect(review.rows[0]!.confidence_reasons).not.toContain("ocr");
    expect(review.rows[1]).toMatchObject({
      category_key: null,
      confidence: "low",
    });
    expect(review.rows[1]!.confidence_reasons).toContain("unknown_category");
    expect(review.rows[1]!.confidence_reasons).not.toContain("ocr");

    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: CONNECTOR,
      model: "gpt-4.1-mini",
      prompt_version: "finances.extract.v3",
      checksum_ok: true,
      row_count: 2,
    });
    expect(writes).toEqual([]);
  });

  it("interprets even a deterministically readable CSV through the AI gateway first", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(VALID_ANSWER);
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("sabadell.csv", fixture("sabadell.csv")),
    );

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.user).toContain("COMPRA TARJETA MERCADONA");
    expect(review.format).toBe("csv");
    expect(review.rows).toHaveLength(2);
  });

  it("converts XLSX rows to TSV text and interprets them through the AI gateway first", async () => {
    const text = extractXlsxText(fixture("statement.xlsx"));
    expect(text).toContain("Resumen anual");
    expect(text).toContain("Fecha\tConcepto\tImporte\tSaldo");
    expect(text).toContain("2026-11-03\tCOMPRA TARJETA MERCADONA 03/11/2026\t-35.1\t964.9");
    expect(text).toContain("2026-11-05\tBIZUM RECIBIDO\t50\t1014.9");
    expect(() => extractXlsxText(fixture("statement.xlsx"), { maxTextBytes: 10 })).toThrow(
      DomainError,
    );

    const { db, writes } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(VALID_ANSWER);
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      xlsxInput(),
    );

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.file).toBeUndefined();
    expect(fake.calls[0]!.user).toContain("COMPRA TARJETA MERCADONA 03/11/2026");
    expect(fake.calls[0]!.user).toContain("2026-11-03\tCOMPRA TARJETA MERCADONA");
    expect(review.format).toBe("xlsx");
    expect(review.rows).toHaveLength(2);
    expect(review.warnings).toEqual([]);
    expect(review.rows[0]!.confidence).toBe("high");
    expect(review.rows[0]!.confidence_reasons).toEqual([
      "no_rule",
      "checksum_ok",
      "ai_estimate_high",
    ]);
    expect(review.rows[0]!.confidence_reasons).not.toContain("ocr");
    expect(review.rows[1]!.confidence).toBe("low");
    expect(review.rows[1]!.confidence_reasons).toContain("unknown_category");
    expect(review.rows[1]!.confidence_reasons).not.toContain("ocr");
    expect(writes).toEqual([]);
  });

  it("keeps deterministic CSV/XLSX behavior when no AI connector is configured", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(VALID_ANSWER);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: undefined }),
      csvInput("sabadell.csv", fixture("sabadell.csv")),
    );
    expect(fake.calls).toHaveLength(0);
    expect(review.format).toBe("csv");
    expect(review.rows).toHaveLength(3);
    expect(review.rows[0]).toMatchObject({ category_key: "home.insurance", confidence: "high" });

    const xlsx = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: undefined }),
      xlsxInput(),
    );
    expect(fake.calls).toHaveLength(0);
    expect(xlsx.format).toBe("xlsx");
    expect(xlsx.rows).toHaveLength(2);

    const disabled = await extractStatement(
      deps(db, { gateway: fake.gateway, ocrEnabled: false }),
      xlsxInput(),
    );
    expect(fake.calls).toHaveLength(0);
    expect(disabled.rows).toHaveLength(2);

    const unknown = await domainError(() =>
      extractStatement(
        { db, now: () => NOW, settingsEncryptionKey: MASTER_KEY, gateway: fake.gateway },
        csvInput("raro.csv"),
      ),
    );
    expect(unknown.code).toBe("validation_failed");
    expect(unknown.details).toMatchObject({ reason: "parser_error" });
    expect(fake.calls).toHaveLength(0);
  });

  it("never calls the gateway for corrupt, empty, unsupported or oversized files", async () => {
    const fake = fakeGateway(VALID_ANSWER);
    const configured = () => deps(fakeDb().db, { gateway: fake.gateway });

    const empty = await domainError(() =>
      extractStatement(configured(), csvInput("vacio.csv", new Uint8Array())),
    );
    expect(empty.details).toMatchObject({ reason: "file_corrupt" });

    const binary = await domainError(() =>
      extractStatement(configured(), csvInput("binario.csv", Buffer.from([0x46, 0x00, 0x31, 0x0a]))),
    );
    expect(binary.details).toMatchObject({ reason: "file_corrupt" });

    const legacy = await domainError(() =>
      extractStatement(
        configured(),
        csvInput(
          "legacy.xls",
          new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
        ),
      ),
    );
    expect(legacy.details).toMatchObject({ reason: "unsupported_format" });

    const truncatedZip = await domainError(() =>
      extractStatement(
        configured(),
        csvInput("roto.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])),
      ),
    );
    expect(truncatedZip.details).toMatchObject({ reason: "file_corrupt" });

    const oversized = await domainError(() =>
      extractStatement(configured(), { ...csvInput("grande.csv"), maxFileBytes: 8 }),
    );
    expect(oversized.code).toBe("payload_too_large");
    expect(oversized.details).toMatchObject({ reason: "file_too_large" });
    expect(fake.calls).toHaveLength(0);
  });

  it("falls back to the deterministic parser with a warning when the AI call fails", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const failed = fakeGateway(VALID_ANSWER, {
      fail: () =>
        new DomainError("conflict", "No AI connector could complete the request", {
          reason: "ai_unavailable",
        }),
    });

    const csv = await extractStatement(
      deps(db, { gateway: failed.gateway }),
      csvInput("sabadell.csv", fixture("sabadell.csv")),
    );
    expect(failed.calls).toHaveLength(1);
    expect(csv.format).toBe("csv");
    expect(csv.rows).toHaveLength(3);
    expect(csv.warnings).toContain(DETERMINISTIC_FALLBACK_WARNING);
    expect(tokenPayload(csv.review_token)).toMatchObject({
      connector_id: null,
      model: null,
      prompt_version: null,
    });

    const invalid = fakeGateway({
      statement: {},
      movements: [],
      warnings: [],
    });
    const xlsx = await extractStatement(
      deps(db, { gateway: invalid.gateway }),
      xlsxInput(),
    );
    expect(invalid.calls).toHaveLength(1);
    expect(xlsx.format).toBe("xlsx");
    expect(xlsx.rows).toHaveLength(2);
    expect(xlsx.warnings).toContain(DETERMINISTIC_FALLBACK_WARNING);

    const unknown = await domainError(() =>
      extractStatement(deps(db, { gateway: failed.gateway }), csvInput("raro.csv")),
    );
    expect(unknown.code).toBe("conflict");
    expect(unknown.details).toMatchObject({ reason: "ai_unavailable" });
  });

  it("lets a matched rule win over the AI category proposal", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const answer = {
      ...VALID_ANSWER,
      statement: {
        ...VALID_ANSWER.statement,
        closing_balance_minor: 98750,
        total_in_minor: 0,
        total_out_minor: -1250,
      },
      movements: [
        {
          ...VALID_ANSWER.movements[0],
          concept: "COMPRA TARJETA MERCADONA 03/11/2026",
          category_key: "food.groceries",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
        },
      ],
    };
    const fake = fakeGateway(answer);
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.rows[0]).toMatchObject({
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      category_key: "home.insurance",
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
      matched_rule_id: "55555555-5555-4555-8555-111111111111",
      rule_source: "rule",
      confidence: "high",
      confidence_reasons: ["rule_matched", "checksum_ok"],
    });
  });

  it("computes high for an AI-first CSV row with a high model estimate, an ok checksum and no rule", async () => {
    const { db } = fakeDb();
    const fake = fakeGateway(VALID_ANSWER);
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.checksum.status).toBe("ok");
    expect(review.rows[0]!.confidence).toBe("high");
    expect(review.rows[0]!.confidence_reasons).toEqual([
      "no_rule",
      "checksum_ok",
      "ai_estimate_high",
    ]);
    expect(review.rows[0]!.confidence_reasons).not.toContain("ocr");
  });

  it("maps the model estimate to high, medium or low on AI-proposed CSV rows", async () => {
    const cases: Array<{ estimate: number | null; expected: string; reason?: string }> = [
      { estimate: 0.95, expected: "high", reason: "ai_estimate_high" },
      { estimate: 0.65, expected: "medium", reason: "ai_estimate_medium" },
      { estimate: 0.35, expected: "low", reason: "ai_estimate_low" },
      { estimate: null, expected: "medium" },
    ];
    for (const testCase of cases) {
      const { db } = fakeDb();
      const fake = fakeGateway(
        singleMovementAnswer({ concept: "MCDONALDS", model_estimate: testCase.estimate }),
      );
      const review = await extractStatement(
        deps(db, { gateway: fake.gateway }),
        csvInput("raro.csv"),
      );
      expect(review.checksum.status).toBe("ok");
      expect(review.rows[0]!.confidence).toBe(testCase.expected);
      if (testCase.reason) {
        expect(review.rows[0]!.confidence_reasons).toContain(testCase.reason);
      } else {
        expect(review.rows[0]!.confidence_reasons).toEqual(["no_rule", "checksum_ok"]);
      }
    }
  });

  it("keeps checksum, unknown-category and missing-category rows from being raised by the estimate", async () => {
    const mismatchDb = fakeDb();
    const mismatchFake = fakeGateway(
      singleMovementAnswer(
        { concept: "MCDONALDS", model_estimate: 0.99 },
        { closing_balance_minor: 98000 },
      ),
    );
    const mismatch = await extractStatement(
      deps(mismatchDb.db, { gateway: mismatchFake.gateway }),
      csvInput("raro.csv"),
    );
    expect(mismatch.checksum.status).toBe("mismatch");
    expect(mismatch.rows[0]!.confidence).toBe("low");
    expect(mismatch.rows[0]!.confidence_reasons).toContain("checksum_failed");

    const unknownDb = fakeDb();
    const unknownFake = fakeGateway(
      singleMovementAnswer({
        concept: "MCDONALDS",
        category_key: "not.a.real_key",
        model_estimate: 0.99,
      }),
    );
    const unknown = await extractStatement(
      deps(unknownDb.db, { gateway: unknownFake.gateway }),
      csvInput("raro.csv"),
    );
    expect(unknown.rows[0]!.category_key).toBeNull();
    expect(unknown.rows[0]!.confidence).toBe("low");
    expect(unknown.rows[0]!.confidence_reasons).toContain("unknown_category");

    const noCategoryDb = fakeDb();
    const noCategoryFake = fakeGateway(
      singleMovementAnswer({
        concept: "MCDONALDS",
        category_key: null,
        model_estimate: 0.99,
      }),
    );
    const noCategory = await extractStatement(
      deps(noCategoryDb.db, { gateway: noCategoryFake.gateway }),
      csvInput("raro.csv"),
    );
    expect(noCategory.rows[0]!.category_key).toBeNull();
    expect(noCategory.rows[0]!.confidence).toBe("medium");
    expect(noCategory.rows[0]!.confidence_reasons).toEqual(["no_rule", "checksum_ok"]);
  });

  it("keeps an AI-proposed row at medium when the checksum is unverifiable", async () => {
    const { db } = fakeDb();
    const fake = fakeGateway(
      singleMovementAnswer(
        { concept: "MCDONALDS", model_estimate: 0.95, balance_after_minor: null },
        {
          opening_balance_minor: null,
          closing_balance_minor: null,
          total_in_minor: null,
          total_out_minor: null,
        },
      ),
    );
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.checksum.status).toBe("unverifiable");
    expect(review.rows[0]!.confidence).toBe("medium");
    expect(review.rows[0]!.confidence_reasons).toEqual([
      "no_rule",
      "checksum_null",
      "ai_estimate_high",
    ]);
  });

  it("never raises a variable-category row above medium with a high model estimate", async () => {
    const { db } = fakeDb({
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
    const fake = fakeGateway(
      singleMovementAnswer({
        concept: "BIZUM ENVIADO A",
        category_key: "food.cafes",
        model_estimate: 0.95,
      }),
    );
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.rows[0]).toMatchObject({
      concept: "BIZUM ENVIADO A",
      category_key: "food.cafes",
      category_variable: true,
      confidence: "medium",
      model_estimate: 0.95,
    });
    expect(review.rows[0]!.confidence_reasons).toEqual([
      "no_rule",
      "checksum_ok",
      "ai_estimate_high",
      "category_variable",
    ]);
  });

  it("keeps a rule-matched row high regardless of the model estimate", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(
      singleMovementAnswer({
        concept: "COMPRA TARJETA MERCADONA 03/11/2026",
        category_key: "food.groceries",
        model_estimate: 0.1,
      }),
    );
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.rows[0]).toMatchObject({
      category_key: "home.insurance",
      rule_source: "rule",
      confidence: "high",
      model_estimate: 0.1,
    });
    expect(review.rows[0]!.confidence_reasons).toEqual(["rule_matched", "checksum_ok"]);
  });

  it("computes high for an AI-first CSV row classified by a rule with an ok checksum", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const answer = {
      ...VALID_ANSWER,
      statement: {
        ...VALID_ANSWER.statement,
        closing_balance_minor: 98750,
        total_in_minor: 0,
        total_out_minor: -1250,
      },
      movements: [
        {
          ...VALID_ANSWER.movements[0],
          concept: "COMPRA TARJETA MERCADONA 03/11/2026",
        },
      ],
    };
    const fake = fakeGateway(answer);
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.checksum.status).toBe("ok");
    expect(review.rows[0]!.confidence).toBe("high");
    expect(review.rows[0]!.confidence_reasons).toEqual(["rule_matched", "checksum_ok"]);
    expect(review.rows[0]!.confidence_reasons).not.toContain("ocr");
  });

  it("drops bad AI amounts and dates like the PDF path and reports the count", async () => {
    const { db } = fakeDb();
    const answer = {
      statement: { ...VALID_ANSWER.statement },
      movements: [
        VALID_ANSWER.movements[0],
        { ...VALID_ANSWER.movements[0], occurred_on: "not-a-date" },
        { ...VALID_ANSWER.movements[0], amount_minor: 0 },
        { ...VALID_ANSWER.movements[0], amount_minor: 12.5 },
      ],
      warnings: ["model note"],
    };
    const fake = fakeGateway(answer);
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("raro.csv"),
    );

    expect(review.rows).toHaveLength(1);
    expect(review.row_count).toBe(1);
    expect(review.rows.map((row) => row.concept)).toEqual(["PANADERIA"]);
    expect(review.dropped_rows).toBe(3);
    expect(review.warnings).toEqual(["model note", "ai_rows_dropped:3"]);
    expect(tokenPayload(review.review_token).row_count).toBe(1);
  });

  it("keeps the currency mismatch check on AI rows", async () => {
    const { db } = fakeDb();
    const fake = fakeGateway({
      ...VALID_ANSWER,
      statement: { ...VALID_ANSWER.statement, currency: "USD" },
    });
    const error = await domainError(() =>
      extractStatement(deps(db, { gateway: fake.gateway }), csvInput("raro.csv")),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({
      reason: "currency_mismatch",
      currency: "USD",
      expected_currency: "EUR",
    });
  });

  it("records only ai_usage through the real Core gateway and sends the statement as text", async () => {
    const { db, writes } = fakeDb();
    const store = createInMemoryAiConnectorStore({ now: () => NOW });
    const usage = createInMemoryAiUsageStore();
    const created = await createAiConnector(
      { store, encryption: createSettingsEncryption(MASTER_KEY), now: () => NOW },
      { name: "Fake OpenAI", provider: "openai", apiKey: "sk-live-test-key-123456" },
    );
    const calls: Array<{ url: string; body: unknown }> = [];
    const transport: AiTransport = async (input, init = {}) => {
      calls.push({
        url: String(input),
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return new Response(
        JSON.stringify({
          model: "gpt-4.1-mini",
          choices: [{ message: { content: JSON.stringify(VALID_ANSWER) } }],
          usage: { prompt_tokens: 700, completion_tokens: 90 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    const connectors: AiConnectorDeps = {
      store,
      encryption: createSettingsEncryption(MASTER_KEY),
      now: () => NOW,
    };
    const gateway = createAiGateway({ connectors, usage, now: () => NOW, transport });

    const review = await extractStatement(
      deps(db, {
        gateway,
        selection: {
          primary: { ...SELECTED_MODEL, connectorId: created.view.id },
          fallbacks: [],
        },
      }),
      csvInput("raro.csv"),
    );

    expect(review.rows).toHaveLength(2);
    expect(calls).toHaveLength(1);
    const body = calls[0]!.body as { messages?: Array<{ content?: unknown }> };
    expect(typeof body.messages?.[1]?.content).toBe("string");
    expect(String(body.messages?.[1]?.content)).toContain("alpha;beta;gamma");
    expect(usage.rows()).toHaveLength(1);
    expect(usage.rows()[0]).toMatchObject({
      connectorId: created.view.id,
      model: "gpt-4.1-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      outcome: "ok",
    });
    expect(writes).toEqual([]);
  });
});
