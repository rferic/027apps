import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { AiModelSelection, AiSelection } from "@027apps/core/ai/gateway.js";
import { extractStatement, type ExtractionDeps } from "./service";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string): Uint8Array => readFileSync(resolve(FIXTURES, name));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "33333333-3333-4333-8333-111111111111";
const USER = "44444444-4444-4444-8444-111111111111";
const CONNECTOR = "66666666-6666-4666-8666-111111111111";
const MASTER_KEY = Buffer.alloc(32, 9).toString("base64");
const NOW = new Date("2026-11-08T10:00:00.000Z");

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

function fakeDb(options: { rules?: Record<string, unknown>[] } = {}): {
  db: QueryClient;
  statements: Array<{ sql: string; params: unknown[] }>;
} {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const db: QueryClient = {
    query: async (sql: string, params: unknown[] = []) => {
      statements.push({ sql, params });
      if (!/^\s*select\b/i.test(sql)) {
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
        return { rows: [] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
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
  file?: unknown;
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

function csvInput(csv: string) {
  return {
    accountId: ACCOUNT,
    bankAccountId: BANK,
    userId: USER,
    file: { bytes: Buffer.from(csv, "utf8"), name: "extracto.csv", mime: "text/csv" },
  };
}

function tokenPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  return JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as Record<string, unknown>;
}

const TWO_MERCHANTS_CSV = [
  "Saldo inicial;1.000,00",
  "Fecha;Concepto;Importe;Saldo",
  "17/11/2026;COMPRA TARJETA MERCADONA;-4,25;995,75",
  "19/11/2026;NETFLIX.COM;-12,99;982,76",
  "Saldo final;982,76",
  "",
].join("\n");

describe("CSV/XLSX AI classification proposals", () => {
  it("proposes categories and attributes for unmatched CSV rows through the gateway", async () => {
    const { db, statements } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway({
      proposals: [
        {
          row: 4,
          category_key: "leisure.subscriptions",
          nature: "subscription",
          recurring: "yes",
          cost_type: "fixed",
          model_estimate: 0.92,
        },
      ],
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput(TWO_MERCHANTS_CSV),
    );

    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    expect(call.moduleKey).toBe("finances");
    expect(call.operation).toBe("classify_movements");
    expect(call.selection).toEqual(SELECTION);
    expect(call.file).toBeUndefined();
    expect(call.system).toMatch(/classifier/i);
    expect(call.user).toContain("food.groceries");
    expect(call.user).toContain("leisure.subscriptions");
    expect(call.user).toContain("NETFLIX.COM");
    expect(call.user).toContain('"row":4');
    // The matched row is not part of the compact payload.
    expect(call.user).not.toContain('"row":3');
    expect(call.user).not.toContain("MERCADONA");
    expect(call.jsonSchema).toMatchObject({ type: "object" });
    expect(call.user).toContain('"amount_minor":-1299');
    expect(call.user).toContain('"direction":"debit"');

    expect(review.format).toBe("csv");
    expect(review.rows).toHaveLength(2);
    expect(review.rows[0]).toMatchObject({
      concept: "COMPRA TARJETA MERCADONA",
      category_key: "food.groceries",
      rule_source: "rule",
      confidence: "high",
      model_estimate: null,
    });
    expect(review.rows[1]).toMatchObject({
      concept: "NETFLIX.COM",
      category_key: "leisure.subscriptions",
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
      beneficiary: "household",
      reimbursable: "no",
      model_estimate: 0.92,
      rule_source: "none",
      confidence: "medium",
    });
    expect(review.rows[1]!.confidence_reasons).toEqual(["no_rule", "checksum_ok"]);
    expect(review.rows[1]!.confidence_reasons).not.toContain("ocr");
    expect(review.warnings).not.toContain("ai_classification_failed");

    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: CONNECTOR,
      model: "gpt-4.1-mini",
      prompt_version: "finances.classify.v1",
    });
    expect(statements.every((statement) => /^\s*select\b/i.test(statement.sql))).toBe(true);
  });

  it("classifies unmatched XLSX rows and keeps the xlsx format", async () => {
    const { db } = fakeDb({ rules: [rule()] });
    const fake = fakeGateway({
      proposals: [
        {
          row: 3,
          category_key: "income.salary",
          nature: "transfer",
          recurring: "no",
          cost_type: "variable",
          model_estimate: 0.7,
        },
      ],
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      {
        accountId: ACCOUNT,
        bankAccountId: BANK,
        userId: USER,
        file: { bytes: fixture("statement.xlsx"), name: "extracto.xlsx" },
      },
    );

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.user).toContain("BIZUM RECIBIDO");
    expect(fake.calls[0]!.user).not.toContain("MERCADONA");
    expect(review.format).toBe("xlsx");
    expect(review.rows[0]).toMatchObject({ category_key: "food.groceries" });
    expect(review.rows[1]).toMatchObject({
      concept: "BIZUM RECIBIDO",
      category_key: "income.salary",
      nature: "transfer",
      model_estimate: 0.7,
    });
  });

  it("never sends matched or silenced rows and rules win over any AI answer", async () => {
    const { db } = fakeDb({
      rules: [
        rule(),
        rule({
          id: "55555555-5555-4555-8555-222222222222",
          pattern: "bar tropical",
          category_key: "food.cafes",
          active: false,
        }),
      ],
    });
    const csv = [
      "Fecha;Concepto;Importe",
      "17/11/2026;COMPRA TARJETA MERCADONA;-4,25",
      "18/11/2026;BAR TROPICAL;-20,00",
      "19/11/2026;NETFLIX.COM;-12,99",
      "",
    ].join("\n");
    const fake = fakeGateway({
      proposals: [
        { row: 2, category_key: "home.other", nature: "one_off", recurring: "no", cost_type: "variable" },
        { row: 3, category_key: "leisure.events", nature: "one_off", recurring: "no", cost_type: "variable" },
        {
          row: 4,
          category_key: "leisure.subscriptions",
          nature: "subscription",
          recurring: "yes",
          cost_type: "fixed",
        },
      ],
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput(csv),
    );

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.user).toContain("NETFLIX.COM");
    expect(fake.calls[0]!.user).not.toContain("MERCADONA");
    expect(fake.calls[0]!.user).not.toContain("BAR TROPICAL");

    expect(review.rows[0]).toMatchObject({
      concept: "COMPRA TARJETA MERCADONA",
      category_key: "food.groceries",
      rule_source: "rule",
    });
    expect(review.rows[1]).toMatchObject({
      concept: "BAR TROPICAL",
      category_key: null,
      rule_source: "silenced",
      model_estimate: null,
    });
    expect(review.rows[2]).toMatchObject({
      concept: "NETFLIX.COM",
      category_key: "leisure.subscriptions",
      nature: "subscription",
      rule_source: "none",
    });
  });

  it("turns an unknown category into null and flags unknown_category", async () => {
    const { db } = fakeDb();
    const fake = fakeGateway({
      proposals: [
        {
          row: 2,
          category_key: "streaming.not.real",
          nature: "subscription",
          recurring: "yes",
          cost_type: "fixed",
          model_estimate: 0.5,
        },
      ],
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("Fecha;Concepto;Importe\n17/11/2026;NETFLIX.COM;-12,99\n"),
    );

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]).toMatchObject({
      concept: "NETFLIX.COM",
      category_key: null,
      nature: null,
      confidence: "low",
      model_estimate: 0.5,
    });
    expect(review.rows[0]!.confidence_reasons).toContain("unknown_category");
  });

  it("keeps the deterministic review with a warning when the AI call fails", async () => {
    const { db } = fakeDb();
    const fake = fakeGateway(() => {
      throw new DomainError("conflict", "No AI connector could complete the request", {
        reason: "ai_unavailable",
      });
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("Fecha;Concepto;Importe\n17/11/2026;NETFLIX.COM;-12,99\n"),
    );

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]).toMatchObject({ category_key: null, confidence: "medium" });
    expect(review.warnings).toContain("ai_classification_failed");
    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: CONNECTOR,
      model: "gpt-4.1-mini",
      prompt_version: "finances.classify.v1",
    });
  });

  it("keeps the deterministic review with a warning when the answer is malformed", async () => {
    const { db } = fakeDb();
    const fake = fakeGateway({ unexpected: true });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("Fecha;Concepto;Importe\n17/11/2026;NETFLIX.COM;-12,99\n"),
    );

    expect(review.rows).toHaveLength(1);
    expect(review.rows[0]).toMatchObject({ category_key: null, confidence: "medium" });
    expect(review.warnings).toContain("ai_classification_failed");
  });

  it("allows only valid attribute domains and ignores proposals for unsent rows", async () => {
    const { db } = fakeDb();
    const csv = [
      "Fecha;Concepto;Importe",
      "17/11/2026;NETFLIX.COM;-12,99",
      "18/11/2026;BAR TROPICAL;-20,00",
      "",
    ].join("\n");
    const fake = fakeGateway({
      proposals: [
        {
          row: 2,
          category_key: "leisure.subscriptions",
          nature: "weekly",
          recurring: "yes",
          cost_type: "fixed",
        },
        {
          row: 3,
          category_key: "food.cafes",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          model_estimate: 1.5,
        },
        {
          row: 99,
          category_key: "food.groceries",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
        },
      ],
    });

    // The third proposal is valid but was never sent (no such row).
    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput(csv),
    );

    expect(review.rows).toHaveLength(2);
    expect(review.rows[0]).toMatchObject({ category_key: null, nature: null });
    expect(review.rows[1]).toMatchObject({ category_key: null, nature: null });
    expect(review.warnings).toContain("ai_classification_failed");
  });

  it("applies a valid proposal while dropping an invalid one", async () => {
    const { db } = fakeDb();
    const csv = [
      "Fecha;Concepto;Importe",
      "17/11/2026;NETFLIX.COM;-12,99",
      "18/11/2026;BAR TROPICAL;-20,00",
      "",
    ].join("\n");
    const fake = fakeGateway({
      proposals: [
        {
          row: 2,
          category_key: "leisure.subscriptions",
          nature: "weekly",
          recurring: "yes",
          cost_type: "fixed",
        },
        {
          row: 3,
          category_key: "food.cafes",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          model_estimate: 0.81,
        },
      ],
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput(csv),
    );

    expect(review.rows[0]).toMatchObject({ category_key: null, nature: null });
    expect(review.rows[1]).toMatchObject({
      concept: "BAR TROPICAL",
      category_key: "food.cafes",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      model_estimate: 0.81,
    });
    expect(review.warnings).toContain("ai_classification_failed");
  });

  it("does not call the gateway without a configured connector or when AI is disabled", async () => {
    const csv = "Fecha;Concepto;Importe\n17/11/2026;NETFLIX.COM;-12,99\n";

    const first = fakeGateway({ proposals: [] });
    const { db: db1 } = fakeDb();
    const noSelection = await extractStatement(
      deps(db1, { gateway: first.gateway, selection: undefined }),
      csvInput(csv),
    );
    expect(first.calls).toHaveLength(0);
    expect(noSelection.rows[0]).toMatchObject({ category_key: null, confidence: "medium" });
    expect(noSelection.warnings).not.toContain("ai_classification_failed");
    expect(tokenPayload(noSelection.review_token)).toMatchObject({
      connector_id: null,
      model: null,
      prompt_version: null,
    });

    const second = fakeGateway({ proposals: [] });
    const { db: db2 } = fakeDb();
    await extractStatement(
      deps(db2, {
        gateway: second.gateway,
        selection: { primary: { ...SELECTED_MODEL, connectorId: "" }, fallbacks: [] },
      }),
      csvInput(csv),
    );
    expect(second.calls).toHaveLength(0);

    const third = fakeGateway({ proposals: [] });
    const { db: db3 } = fakeDb();
    const disabled = await extractStatement(
      deps(db3, { gateway: third.gateway, ocrEnabled: false }),
      csvInput(csv),
    );
    expect(third.calls).toHaveLength(0);
    expect(disabled.warnings).not.toContain("ai_classification_failed");
  });
});
