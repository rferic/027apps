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
import { parseAiStatementAnswer } from "./pdf-ai";
import { extractStatement, type ExtractionDeps } from "./service";
import { DETERMINISTIC_FALLBACK_WARNING } from "./tabular-ai";
import { deriveReviewKey, verifyReviewToken } from "./token";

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
  rules?: Record<string, unknown>[];
  conceptPatterns?: Record<string, unknown>[];
} = {}): {
  db: QueryClient;
  statements: Statement[];
  writes: Statement[];
} {
  const statements: Statement[] = [];
  const writes: Statement[] = [];
  const db: QueryClient = {
    query: async (sql: string, params: unknown[] = []) => {
      const statement = { sql, params };
      statements.push(statement);
      if (!/^\s*select\b/i.test(sql)) {
        writes.push(statement);
        throw new Error(`extraction attempted a write: ${sql}`);
      }
      if (sql.includes("from module_finances.members")) {
        return { rows: [{ role: "owner" }] };
      }
      if (sql.includes("from module_finances.bank_accounts")) {
        return {
          rows: [{ id: BANK, currency: "EUR", import_profile: null }],
        };
      }
      if (sql.includes("from module_finances.rules")) {
        return { rows: options.rules ?? [] };
      }
      if (sql.includes("from module_finances.concept_patterns")) {
        return { rows: options.conceptPatterns ?? [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements, writes };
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
  options: { connectorId?: string; model?: string } = {},
): {
  gateway: Required<Pick<ExtractionDeps, "gateway">>["gateway"];
  calls: CompleteCall[];
} {
  const calls: CompleteCall[] = [];
  const gateway = {
    complete: async (input: CompleteCall) => {
      calls.push(input);
      const json = typeof answer === "function" ? answer(input) : answer;
      return {
        json,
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

function pdfInput(name: string, mime = "application/pdf") {
  return {
    accountId: ACCOUNT,
    bankAccountId: BANK,
    userId: USER,
    file: { bytes: fixture(name), name, mime },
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

function tokenPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  return JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as Record<string, unknown>;
}

describe("PDF statement extraction", () => {
  it("interprets a text-layer PDF through the AI when configured", async () => {
    const { db, statements, writes } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(VALID_ANSWER);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      pdfInput("statement-text.pdf"),
    );

    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    expect(call.moduleKey).toBe("finances");
    expect(call.operation).toBe("extract_statement");
    expect(call.file).toBeDefined();
    expect(call.file!.mime).toBe("application/pdf");
    expect(call.file!.name).toBe("statement-text.pdf");
    expect(call.system).toMatch(/any bank/i);
    expect(call.system).toMatch(/decimal comma or dot/i);
    expect(call.user).toContain("food.groceries");

    expect(review.format).toBe("pdf");
    expect(review.rows).toHaveLength(2);
    expect(review.row_count).toBe(2);
    expect(review.period_start).toBe("2026-11-01");
    expect(review.period_end).toBe("2026-11-30");
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum_ok).toBe(true);
    expect(review.profile).toBeNull();
    expect(review.rows[0]).toMatchObject({
      occurred_on: "2026-11-02",
      amount_minor: -1250,
      direction: "debit",
      concept: "PANADERIA",
      category_key: "food.groceries",
      model_estimate: 0.91,
    });
    expect(review.rows[0]!.confidence).toBe("low");
    expect(review.rows[0]!.confidence_reasons).toContain("ocr");

    const payload = tokenPayload(review.review_token);
    expect(payload).toMatchObject({
      account_id: ACCOUNT,
      bank_account_id: BANK,
      user_id: USER,
      connector_id: CONNECTOR,
      model: "gpt-4.1-mini",
      prompt_version: "finances.extract.v2",
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      checksum_ok: true,
      row_count: 2,
    });
    expect(JSON.stringify(payload)).not.toContain("PANADERIA");
    expect(JSON.stringify(payload)).not.toContain("1250");
    expect(
      verifyReviewToken(review.review_token, deriveReviewKey(MASTER_KEY)!, {
        now: NOW,
        expected: { account_id: ACCOUNT, bank_account_id: BANK, user_id: USER },
      }),
    ).toMatchObject({ row_count: 2 });

    // Every module table stays empty: the use case only ever reads.
    expect(writes).toEqual([]);
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
  });

  it("extracts a text-layer PDF locally when no AI connector is configured", async () => {
    const { db, statements, writes } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway(VALID_ANSWER);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: undefined }),
      pdfInput("statement-text.pdf"),
    );

    expect(fake.calls).toHaveLength(0);
    expect(review.format).toBe("pdf");
    expect(review.rows).toHaveLength(3);
    expect(review.row_count).toBe(3);
    expect(review.period_start).toBe("2026-11-01");
    expect(review.period_end).toBe("2026-11-30");
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum_ok).toBe(true);
    expect(review.profile).toMatchObject({
      date_column: "Fecha",
      concept_column: "Concepto",
      amount_column: "Importe",
      balance_column: "Saldo",
      amount_sign: "signed",
    });
    expect(review.profile_detected).toBe(true);
    expect(review.rows[0]).toMatchObject({
      occurred_on: "2026-11-03",
      amount_minor: -4250,
      direction: "debit",
      concept: "COMPRA TARJETA MERCADONA 03/11/2026",
      category_key: "food.groceries",
      confidence: "high",
      rule_source: "rule",
    });
    expect(review.rows[1]).toMatchObject({
      occurred_on: "2026-11-05",
      amount_minor: 150000,
      category_key: null,
      confidence: "medium",
    });
    expect(review.rows[2]).toMatchObject({
      occurred_on: "2026-11-17",
      amount_minor: -12000,
      concept: "ADEUDO SEGURO MAPFRE POLIZA 88213",
    });
    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: null,
      model: null,
      prompt_version: null,
      row_count: 3,
    });
    expect(writes).toEqual([]);
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
  });

  it("extracts a scanned PDF through the gateway and validates the model rows", async () => {
    const { db, writes } = fakeDb();
    const fake = fakeGateway(VALID_ANSWER);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      pdfInput("statement-scanned.pdf"),
    );

    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    expect(call.moduleKey).toBe("finances");
    expect(call.operation).toBe("extract_statement");
    expect(call.selection).toEqual(SELECTION);
    expect(call.file).toBeDefined();
    expect(call.file!.mime).toBe("application/pdf");
    expect(call.file!.name).toBe("statement-scanned.pdf");
    expect(Buffer.from(call.file!.bytes).equals(Buffer.from(fixture("statement-scanned.pdf")))).toBe(
      true,
    );
    expect(call.system).toMatch(/extractor/i);
    expect(call.user).toContain("food.groceries");
    expect(call.jsonSchema).toMatchObject({ type: "object" });

    expect(review.format).toBe("pdf");
    expect(review.profile).toBeNull();
    expect(review.rows).toHaveLength(2);
    expect(review.row_count).toBe(2);
    expect(review.dropped_rows).toBe(0);
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum_ok).toBe(true);

    expect(review.rows[0]).toMatchObject({
      occurred_on: "2026-11-02",
      amount_minor: -1250,
      direction: "debit",
      concept: "PANADERIA",
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      model_estimate: 0.91,
      rule_source: "none",
    });
    expect(review.rows[0]!.confidence_reasons).toContain("ocr");
    expect(review.rows[0]!.confidence).toBe("low");

    // An unknown category is never guessed: it stays uncategorised and lowers confidence.
    expect(review.rows[1]).toMatchObject({
      occurred_on: "2026-11-04",
      amount_minor: 5000,
      direction: "credit",
      category_key: null,
      model_estimate: null,
    });
    expect(review.rows[1]!.confidence).toBe("low");

    const payload = tokenPayload(review.review_token);
    expect(payload).toMatchObject({
      connector_id: CONNECTOR,
      model: "gpt-4.1-mini",
      prompt_version: "finances.extract.v2",
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      checksum_ok: true,
      row_count: 2,
    });
    expect(JSON.stringify(payload)).not.toContain("PANADERIA");
    expect(JSON.stringify(payload)).not.toContain("1250");
    expect(writes).toEqual([]);
  });

  it("falls back to the deterministic text-layer PDF when AI fails, and surfaces the AI error for a scanned PDF", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const failed = fakeGateway(VALID_ANSWER);
    failed.gateway.complete = async (input) => {
      failed.calls.push(input);
      throw new DomainError("conflict", "No AI connector could complete the request", {
        reason: "ai_unavailable",
      });
    };

    const review = await extractStatement(
      deps(db, { gateway: failed.gateway }),
      pdfInput("statement-text.pdf"),
    );
    expect(failed.calls).toHaveLength(1);
    expect(review.format).toBe("pdf");
    expect(review.rows).toHaveLength(3);
    expect(review.profile).toMatchObject({ date_column: "Fecha", concept_column: "Concepto" });
    expect(review.warnings).toContain(DETERMINISTIC_FALLBACK_WARNING);
    expect(tokenPayload(review.review_token).connector_id).toBeNull();

    const scanned = await domainError(() =>
      extractStatement(deps(db, { gateway: failed.gateway }), pdfInput("statement-scanned.pdf")),
    );
    expect(failed.calls).toHaveLength(2);
    expect(scanned.code).toBe("conflict");
    expect(scanned.details).toMatchObject({ reason: "ai_unavailable" });
  });

  it("drops only the malformed model rows and reports how many", async () => {
    const { db, writes } = fakeDb();
    const answer = {
      statement: { ...VALID_ANSWER.statement },
      movements: [
        VALID_ANSWER.movements[0],
        { ...VALID_ANSWER.movements[0], occurred_on: "not-a-date" },
        { ...VALID_ANSWER.movements[0], amount_minor: 0 },
        { ...VALID_ANSWER.movements[0], amount_minor: 12.5 },
        { ...VALID_ANSWER.movements[0], concept: "CAFE", category_key: null },
      ],
      warnings: [],
    };
    const fake = fakeGateway(answer);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      pdfInput("statement-scanned.pdf"),
    );

    expect(review.rows).toHaveLength(2);
    expect(review.row_count).toBe(2);
    expect(review.rows.map((row) => row.concept)).toEqual(["PANADERIA", "CAFE"]);
    expect(review.dropped_rows).toBe(3);
    expect(review.warnings).toContain("ai_rows_dropped:3");
    expect(tokenPayload(review.review_token).row_count).toBe(2);
    expect(writes).toEqual([]);
  });

  it("marks the review when the totals the model returns do not square", async () => {
    const { db } = fakeDb();
    const answer = {
      ...VALID_ANSWER,
      statement: {
        ...VALID_ANSWER.statement,
        closing_balance_minor: 90000,
        total_in_minor: 9999,
      },
    };
    const fake = fakeGateway(answer);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      pdfInput("statement-scanned.pdf"),
    );

    expect(review.checksum.status).toBe("mismatch");
    expect(review.checksum_ok).toBe(false);
    expect(review.checksum_ack_required).toBe(true);
    expect(review.rows.every((row) => row.confidence === "low")).toBe(true);
    expect(review.rows[0]!.confidence_reasons).toContain("checksum_failed");
    expect(review.rows).toHaveLength(2);
  });

  it("marks a statement without totals or balances as unverifiable, never ok", async () => {
    const { db } = fakeDb();
    const answer = {
      statement: {
        ...VALID_ANSWER.statement,
        opening_balance_minor: null,
        closing_balance_minor: null,
        total_in_minor: null,
        total_out_minor: null,
      },
      movements: VALID_ANSWER.movements.map((movement) => ({
        ...movement,
        balance_after_minor: null,
      })),
      warnings: [],
    };
    const fake = fakeGateway(answer);

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      pdfInput("statement-scanned.pdf"),
    );

    expect(review.checksum.status).toBe("unverifiable");
    expect(review.checksum_ok).toBeNull();
    expect(review.checksum_ack_required).toBe(true);
    expect(review.checksum.declared.total_in_minor).toBeNull();
    expect(review.checksum.declared.total_out_minor).toBeNull();
  });

  it("records only ai_usage through the real Core gateway and writes no module table", async () => {
    const { db, statements, writes } = fakeDb();
    const store = createInMemoryAiConnectorStore({ now: () => NOW });
    const usage = createInMemoryAiUsageStore();
    const created = await createAiConnector(
      { store, encryption: createSettingsEncryption(MASTER_KEY), now: () => NOW },
      {
        name: "Fake OpenAI",
        provider: "openai",
        apiKey: "sk-live-test-key-123456",
      },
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
      pdfInput("statement-scanned.pdf"),
    );

    expect(review.rows).toHaveLength(2);
    expect(calls).toHaveLength(1);
    const body = calls[0]!.body as { model?: string; messages?: Array<{ content?: unknown }> };
    expect(body.model).toBe("gpt-4.1-mini");
    expect(body.messages?.[1]?.content).toEqual([
      expect.objectContaining({ type: "text" }),
      {
        type: "file",
        file: {
          filename: "statement-scanned.pdf",
          file_data: `data:application/pdf;base64,${Buffer.from(
            fixture("statement-scanned.pdf"),
          ).toString("base64")}`,
        },
      },
    ]);
    expect(usage.rows()).toHaveLength(1);
    expect(usage.rows()[0]).toMatchObject({
      connectorId: created.view.id,
      model: "gpt-4.1-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 700,
      outputTokens: 90,
      estimatedMicros: 10_000,
      costMicros: 790,
      outcome: "ok",
    });
    // The module tables stay empty: only SELECTs on the module schema, no writes anywhere.
    expect(writes).toEqual([]);
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: created.view.id,
      model: "gpt-4.1-mini",
    });
  });

  it("refuses a scanned PDF when no AI connector is configured", async () => {
    const { db } = fakeDb();
    const error = await domainError(() =>
      extractStatement(
        { db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
        pdfInput("statement-scanned.pdf"),
      ),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "pdf_requires_vision" });
  });

  it("refuses a corrupt PDF as file_corrupt", async () => {
    const { db } = fakeDb();
    const error = await domainError(() =>
      extractStatement(deps(db), {
        accountId: ACCOUNT,
        bankAccountId: BANK,
        userId: USER,
        file: {
          bytes: Buffer.from("%PDF-1.4\nnot a real pdf", "latin1"),
          name: "roto.pdf",
          mime: "application/pdf",
        },
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({ reason: "file_corrupt" });
  });

  it("normalises newest-first AI movements to chronological order", () => {
    const parsed = parseAiStatementAnswer(
      {
        ...VALID_ANSWER,
        movements: [VALID_ANSWER.movements[1], VALID_ANSWER.movements[0]],
      },
      { connectorId: "connector", model: "model" },
    );

    expect(parsed.rows.map((row) => [row.source_row, row.occurred_on])).toEqual([
      [2, "2026-11-02"],
      [1, "2026-11-04"],
    ]);
  });
});
