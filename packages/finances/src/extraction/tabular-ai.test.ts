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
import { splitCsvRows } from "./csv";
import { MAX_AI_MOVEMENTS, parseAiStatementPart } from "./pdf-ai";
import { extractStatement, type ExtractionDeps } from "./service";
import {
  aiRowsPerChunk,
  DETERMINISTIC_FALLBACK_WARNING,
  extractTabularWithAi,
  MAX_AI_CHUNK_CONCURRENCY,
  mergeParts,
  splitStatementForAi,
} from "./tabular-ai";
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
const CHUNKED_MODEL: AiModelSelection = {
  ...SELECTED_MODEL,
  model: "glm-5.3-flash",
  maxInputTokens: 128000,
  maxOutputTokens: 16000,
};
const CHUNKED_SELECTION: AiSelection = { primary: CHUNKED_MODEL, fallbacks: [] };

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

function scriptedGateway(
  handler: (input: CompleteCall, callIndex: number) => unknown,
): {
  gateway: Required<Pick<ExtractionDeps, "gateway">>["gateway"];
  calls: CompleteCall[];
} {
  const calls: CompleteCall[] = [];
  const gateway = {
    complete: async (input: CompleteCall) => {
      calls.push(input);
      const value = handler(input, calls.length - 1);
      if (value instanceof Error) throw value;
      return {
        json: value,
        connectorId: CONNECTOR,
        model: "glm-5.3-flash",
        usage: { inputTokens: 500, outputTokens: 120, costMicros: 440 },
      };
    },
  };
  return { gateway, calls };
}

interface GatedCall {
  input: CompleteCall;
  part: number;
  rowCount: number;
  done: boolean;
  resolve: (answer: unknown) => void;
  reject: (error: unknown) => void;
}

/** Gateway whose answers stay pending until the test settles each call. */
function gatedGateway(): {
  gateway: Required<Pick<ExtractionDeps, "gateway">>["gateway"];
  calls: CompleteCall[];
  pending: GatedCall[];
  unresolved: () => GatedCall[];
  maxActive: () => number;
} {
  const calls: CompleteCall[] = [];
  const pending: GatedCall[] = [];
  let active = 0;
  let peak = 0;
  const gateway = {
    complete: (input: CompleteCall) => {
      calls.push(input);
      active += 1;
      peak = Math.max(peak, active);
      let resolveAnswer!: (value: unknown) => void;
      let rejectAnswer!: (error: unknown) => void;
      const answer = new Promise<unknown>((resolve, reject) => {
        resolveAnswer = resolve;
        rejectAnswer = reject;
      });
      const entry: GatedCall = {
        input,
        part: partInfo(input.user).index,
        rowCount: parseChunkMovements(statementFromUser(input.user)).length,
        done: false,
        resolve: (value) => {
          if (entry.done) return;
          entry.done = true;
          resolveAnswer(value);
        },
        reject: (error) => {
          if (entry.done) return;
          entry.done = true;
          rejectAnswer(error);
        },
      };
      pending.push(entry);
      return answer
        .finally(() => {
          active -= 1;
        })
        .then((json) => ({
          json,
          connectorId: CONNECTOR,
          model: "glm-5.3-flash",
          usage: { inputTokens: 500, outputTokens: 120, costMicros: 440 },
        }));
    },
  };
  return {
    gateway,
    calls,
    pending,
    unresolved: () => pending.filter((entry) => !entry.done),
    maxActive: () => peak,
  };
}

async function flushUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (predicate()) return;
    await Promise.resolve();
  }
  throw new Error("condition was not met");
}

function statementFromUser(user: string): string {
  const start = user.indexOf("<statement>\n");
  const end = user.lastIndexOf("\n</statement>");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return user.slice(start + "<statement>\n".length, end);
}

interface FixtureMovement {
  concept: string;
  date: string;
  amountMinor: number;
  balanceMinor: number;
}

function moneyToMinor(text: string): number {
  const trimmed = text.trim();
  if (trimmed.endsWith("EUR")) {
    const number = trimmed.slice(0, -3).replace(/\./g, "").replace(",", ".");
    return Math.round(Number(number) * 100);
  }
  return Math.round(Number(trimmed) * 100);
}

function isoFromDdMmYyyy(text: string): string {
  const [day, month, year] = text.split("/");
  return `${year}-${month}-${day}`;
}

function parseChunkMovements(statement: string): FixtureMovement[] {
  const rows = splitCsvRows(statement, ";");
  const headerIndex = rows.findIndex(
    (cells) =>
      cells.some((cell) => cell.toLowerCase() === "concepto") &&
      cells.some((cell) => cell.toLowerCase() === "fecha"),
  );
  expect(headerIndex).toBeGreaterThanOrEqual(0);
  return rows.slice(headerIndex + 1).map((cells) => ({
    concept: cells[0] ?? "",
    date: cells[1] ?? "",
    amountMinor: moneyToMinor(cells[2] ?? ""),
    balanceMinor: moneyToMinor(cells[3] ?? ""),
  }));
}

function partInfo(user: string): { index: number; total: number } {
  const match = /This is part (\d+) of (\d+) of the statement/.exec(user);
  if (!match) return { index: 0, total: 1 };
  return { index: Number(match[1]) - 1, total: Number(match[2]) };
}

/** Simulates a model reading one chunk: movements and per-part metadata. */
function standardAnswer(
  input: CompleteCall,
  options: { warningsFor?: (partIndex: number) => string[] } = {},
): unknown {
  const rows = parseChunkMovements(statementFromUser(input.user));
  const { index, total } = partInfo(input.user);
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  const sortedDates = rows.map((row) => isoFromDdMmYyyy(row.date)).sort();
  return {
    statement: {
      period_start: sortedDates[0],
      period_end: sortedDates[sortedDates.length - 1],
      currency: "EUR",
      opening_balance_minor: index === 0 ? first.balanceMinor - first.amountMinor : null,
      closing_balance_minor: index === total - 1 ? last.balanceMinor : null,
      total_in_minor: rows
        .filter((row) => row.amountMinor > 0)
        .reduce((sum, row) => sum + row.amountMinor, 0),
      total_out_minor: rows
        .filter((row) => row.amountMinor < 0)
        .reduce((sum, row) => sum + row.amountMinor, 0),
      bank_name: index === 0 ? "CaixaBank" : null,
      account_last4: index === 0 ? "0000" : null,
    },
    movements: rows.map((row) => ({
      occurred_on: isoFromDdMmYyyy(row.date),
      amount_minor: row.amountMinor,
      balance_after_minor: row.balanceMinor,
      concept: row.concept,
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      model_estimate: 0.9,
    })),
    warnings: options.warningsFor?.(index) ?? [],
  };
}

function syntheticStatement(rowCount: number): string {
  const lines = ["Concepto;Fecha;Importe;Saldo"];
  let balance = 0;
  for (let index = 0; index < rowCount; index += 1) {
    const amount = index % 2 === 0 ? -100 : 50;
    balance += amount;
    const day = String(1 + Math.floor(index / 20)).padStart(2, "0");
    lines.push(
      `MOVIMIENTO ${String(index + 1).padStart(3, "0")};${day}/09/2026;` +
        `${(amount / 100).toFixed(2)};${(balance / 100).toFixed(2)}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/** Parsed part with one movement, for focused merge metadata tests. */
function rawPart(statementOverrides: Record<string, unknown> = {}) {
  return parseAiStatementPart({
    statement: {
      period_start: "2026-09-01",
      period_end: "2026-09-30",
      currency: "EUR",
      opening_balance_minor: null,
      closing_balance_minor: null,
      total_in_minor: null,
      total_out_minor: null,
      bank_name: null,
      account_last4: null,
      ...statementOverrides,
    },
    movements: [
      {
        occurred_on: "2026-09-01",
        amount_minor: -100,
        balance_after_minor: null,
        concept: "MOVIMIENTO",
        category_key: "food.groceries",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        model_estimate: 0.9,
      },
    ],
    warnings: [],
  });
}

/**
 * Simulates a model that derives each slice's opening/closing from its first
 * and last row and computes slice totals, like a chunked answer that ignored
 * the statement-level literal rule.
 */
function sliceDerivedAnswer(input: CompleteCall): unknown {
  const rows = parseChunkMovements(statementFromUser(input.user));
  const { index } = partInfo(input.user);
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  const sortedDates = rows.map((row) => isoFromDdMmYyyy(row.date)).sort();
  return {
    statement: {
      period_start: sortedDates[0],
      period_end: sortedDates[sortedDates.length - 1],
      currency: "EUR",
      opening_balance_minor: first.balanceMinor - first.amountMinor,
      closing_balance_minor: last.balanceMinor,
      total_in_minor: rows
        .filter((row) => row.amountMinor > 0)
        .reduce((sum, row) => sum + row.amountMinor, 0),
      total_out_minor: rows
        .filter((row) => row.amountMinor < 0)
        .reduce((sum, row) => sum + row.amountMinor, 0),
      bank_name: index === 0 ? "CaixaBank" : null,
      account_last4: index === 0 ? "0000" : null,
    },
    movements: rows.map((row) => ({
      occurred_on: isoFromDdMmYyyy(row.date),
      amount_minor: row.amountMinor,
      balance_after_minor: row.balanceMinor,
      concept: row.concept,
      category_key: "food.groceries",
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      model_estimate: 0.9,
    })),
    warnings: [],
  };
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
      prompt_version: "finances.extract.v5",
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
    expect(failed.calls).toHaveLength(2);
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
    expect(invalid.calls).toHaveLength(3);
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

describe("chunked metadata merge", () => {
  it("keeps single-part metadata exactly as returned", () => {
    const merged = mergeParts([
      rawPart({
        opening_balance_minor: 100000,
        closing_balance_minor: 98750,
        total_in_minor: 5000,
        total_out_minor: -1250,
      }),
    ]);
    expect(merged.metadata).toEqual({
      opening_balance_minor: 100000,
      closing_balance_minor: 98750,
      total_in_minor: 5000,
      total_out_minor: -1250,
      period_start: "2026-09-01",
      period_end: "2026-09-30",
    });
  });

  it("keeps opening and closing only when every non-null part value agrees", () => {
    const agreed = mergeParts([
      rawPart({ opening_balance_minor: 100000, closing_balance_minor: null }),
      rawPart({ opening_balance_minor: 100000, closing_balance_minor: 98750 }),
    ]);
    expect(agreed.metadata).toMatchObject({
      opening_balance_minor: 100000,
      closing_balance_minor: 98750,
    });

    const onlyOnePart = mergeParts([
      rawPart({ opening_balance_minor: 100000, closing_balance_minor: 98750 }),
      rawPart(),
    ]);
    expect(onlyOnePart.metadata).toMatchObject({
      opening_balance_minor: 100000,
      closing_balance_minor: 98750,
    });

    const sliceDerived = mergeParts([
      rawPart({ opening_balance_minor: 46200, closing_balance_minor: 30000 }),
      rawPart({ opening_balance_minor: -500, closing_balance_minor: 100000 }),
      rawPart({ opening_balance_minor: 50000, closing_balance_minor: 900 }),
    ]);
    expect(sliceDerived.metadata).toMatchObject({
      opening_balance_minor: null,
      closing_balance_minor: null,
      period_start: "2026-09-01",
      period_end: "2026-09-30",
    });
  });

  it("keeps totals only when every part declares the same non-null value", () => {
    const agreed = mergeParts([
      rawPart({ total_in_minor: 5000, total_out_minor: -1250 }),
      rawPart({ total_in_minor: 5000, total_out_minor: -1250 }),
    ]);
    expect(agreed.metadata).toMatchObject({
      total_in_minor: 5000,
      total_out_minor: -1250,
    });

    const differing = mergeParts([
      rawPart({ total_in_minor: 1000, total_out_minor: -500 }),
      rawPart({ total_in_minor: 4000, total_out_minor: -750 }),
    ]);
    expect(differing.metadata).toMatchObject({
      total_in_minor: null,
      total_out_minor: null,
    });

    const partial = mergeParts([
      rawPart({ total_in_minor: 5000, total_out_minor: -1250 }),
      rawPart(),
    ]);
    expect(partial.metadata).toMatchObject({
      total_in_minor: null,
      total_out_minor: null,
    });
  });
});

describe("chunked tabular AI extraction", () => {
  it("derives the rows per chunk from the model output budget", () => {
    expect(aiRowsPerChunk(16000)).toBe(80);
    expect(aiRowsPerChunk(2000)).toBe(20);
    expect(aiRowsPerChunk(6000)).toBe(50);
    expect(aiRowsPerChunk(1_000_000)).toBe(80);
    expect(aiRowsPerChunk(0)).toBe(20);
  });

  it("splits CSV keeping preamble, header and quoted multiline cells intact", () => {
    const csv = [
      "Titular;Persona de prueba",
      "Periodo;01/09/2026-30/09/2026",
      "Concepto;Fecha;Importe;Saldo",
      '"PAGO; UNO";01/09/2026;-1.00;100.00',
      '"LINEA 1\nLINEA 2";02/09/2026;-2.00;98.00',
      '"DICE ""HOLA""";03/09/2026;-3.00;95.00',
    ].join("\n");

    const plan = splitStatementForAi({ text: csv, format: "csv", rowsPerChunk: 2 });
    expect(plan.totalRows).toBe(3);
    expect(plan.chunks).toHaveLength(2);
    expect(plan.chunks[0]!.text).toContain("Titular;Persona de prueba");
    expect(plan.chunks[0]!.text).toContain("Concepto;Fecha;Importe;Saldo");
    expect(plan.chunks[0]!.text).toContain('"PAGO; UNO"');
    expect(plan.chunks[0]!.text).toContain('"LINEA 1\nLINEA 2"');
    expect(plan.chunks[0]!.text).not.toContain("DICE");
    expect(plan.chunks[0]!.rows).toHaveLength(2);
    expect(plan.chunks[1]!.text).toContain("Titular;Persona de prueba");
    expect(plan.chunks[1]!.text).toContain("Concepto;Fecha;Importe;Saldo");
    expect(plan.chunks[1]!.text).toContain('"DICE ""HOLA"""');
    expect(plan.chunks[1]!.text).not.toContain("PAGO; UNO");
    expect(plan.chunks[1]!.rows).toHaveLength(1);

    const single = splitStatementForAi({ text: csv, format: "csv", rowsPerChunk: 10 });
    expect(single.chunks).toHaveLength(1);
    expect(single.chunks[0]!.text).toBe(csv);
  });

  it("splits XLSX TSV rows repeating the header rows", () => {
    const tsv = [
      "Resumen anual",
      "Fecha\tConcepto\tImporte\tSaldo",
      "2026-11-01\tUNO\t-1\t9",
      "2026-11-02\tDOS\t-2\t7",
      "2026-11-03\tTRES\t-3\t4",
      "2026-11-04\tCUATRO\t-4\t0",
      "2026-11-05\tCINCO\t5\t5",
    ].join("\n");

    const plan = splitStatementForAi({ text: tsv, format: "xlsx", rowsPerChunk: 2 });
    expect(plan.totalRows).toBe(5);
    expect(plan.chunks.map((chunk) => chunk.rows.length)).toEqual([2, 2, 1]);
    for (const chunk of plan.chunks) {
      expect(chunk.text).toContain("Resumen anual");
      expect(chunk.text).toContain("Fecha\tConcepto\tImporte\tSaldo");
    }
    expect(plan.chunks[0]!.text).toContain("UNO");
    expect(plan.chunks[0]!.text).not.toContain("TRES");
    expect(plan.chunks[2]!.text).toContain("CINCO");
  });

  it("starts every chunk of a 380-row statement concurrently before any answer resolves", async () => {
    const { db } = fakeDb();
    const bytes = fixture("caixabank-380.csv");
    const gated = gatedGateway();
    const running = extractStatement(
      deps(db, { gateway: gated.gateway, selection: CHUNKED_SELECTION }),
      csvInput("caixabank-380.csv", bytes),
    );

    await flushUntil(() => gated.pending.length === 5);
    expect(gated.unresolved()).toHaveLength(MAX_AI_CHUNK_CONCURRENCY);
    expect(gated.maxActive()).toBe(MAX_AI_CHUNK_CONCURRENCY);
    expect(gated.pending.map((call) => call.part).sort()).toEqual([0, 1, 2, 3, 4]);

    for (const call of [...gated.pending]) call.resolve(standardAnswer(call.input));
    const review = await running;

    expect(gated.calls).toHaveLength(5);
    expect(review.rows).toHaveLength(380);
  });

  it("bounds chunk concurrency and queues the remaining chunks as slots free", async () => {
    const gated = gatedGateway();
    const bytes = new TextEncoder().encode(syntheticStatement(140));
    const running = extractTabularWithAi({
      format: "csv",
      bytes,
      currency: "EUR",
      rules: [],
      locale: "es",
      gateway: gated.gateway,
      selection: SELECTION,
    });

    await flushUntil(() => gated.unresolved().length === MAX_AI_CHUNK_CONCURRENCY);
    expect(gated.calls).toHaveLength(MAX_AI_CHUNK_CONCURRENCY);
    expect(gated.maxActive()).toBe(MAX_AI_CHUNK_CONCURRENCY);

    const first = gated.unresolved()[0]!;
    first.resolve(standardAnswer(first.input));
    await flushUntil(
      () =>
        gated.calls.length === MAX_AI_CHUNK_CONCURRENCY + 1 &&
        gated.unresolved().length === MAX_AI_CHUNK_CONCURRENCY,
    );
    expect(gated.maxActive()).toBe(MAX_AI_CHUNK_CONCURRENCY);

    const second = gated.unresolved()[0]!;
    second.resolve(standardAnswer(second.input));
    await flushUntil(() => gated.calls.length === MAX_AI_CHUNK_CONCURRENCY + 2);
    expect(gated.unresolved()).toHaveLength(MAX_AI_CHUNK_CONCURRENCY);
    expect(gated.maxActive()).toBe(MAX_AI_CHUNK_CONCURRENCY);

    for (const call of gated.unresolved()) call.resolve(standardAnswer(call.input));
    const result = await running;

    expect(gated.calls).toHaveLength(7);
    expect(gated.maxActive()).toBe(MAX_AI_CHUNK_CONCURRENCY);
    expect(
      gated.calls.map((call) => partInfo(call.user).index).sort((left, right) => left - right),
    ).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(result.rows).toHaveLength(140);
  });

  it("merges chunks in original order even when later chunks resolve first", async () => {
    const gated = gatedGateway();
    const bytes = new TextEncoder().encode(syntheticStatement(100));
    const running = extractTabularWithAi({
      format: "csv",
      bytes,
      currency: "EUR",
      rules: [],
      locale: "es",
      gateway: gated.gateway,
      selection: SELECTION,
    });

    await flushUntil(() => gated.pending.length === 5);
    const warningsByPart: string[][] = [
      ["first warning", "shared warning"],
      ["shared warning"],
      [],
      ["middle warning"],
      ["last warning"],
    ];
    const lastToFirst = [...gated.pending].sort((left, right) => right.part - left.part);
    for (const call of lastToFirst) {
      call.resolve(
        standardAnswer(call.input, { warningsFor: (index) => warningsByPart[index] ?? [] }),
      );
      await Promise.resolve();
      await Promise.resolve();
    }

    const result = await running;
    expect(result.rows).toHaveLength(100);
    expect(result.rows.map((row) => row.concept)).toEqual(
      Array.from({ length: 100 }, (_, index) => `MOVIMIENTO ${String(index + 1).padStart(3, "0")}`),
    );
    expect(result.rows.map((row) => row.source_row)).toEqual(
      Array.from({ length: 100 }, (_, index) => index + 1),
    );
    expect(result.metadata.opening_balance_minor).toBe(0);
    expect(result.metadata.closing_balance_minor).toBe(-2500);
    expect(result.warnings).toEqual([
      "first warning",
      "shared warning",
      "middle warning",
      "last warning",
    ]);
  });

  it("retries a failing chunk without reordering results or blocking the other chunks", async () => {
    const gated = gatedGateway();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const running = extractTabularWithAi({
      format: "csv",
      bytes,
      currency: "EUR",
      rules: [],
      locale: "es",
      gateway: gated.gateway,
      selection: SELECTION,
    });

    await flushUntil(() => gated.pending.length === 2);
    const partOne = gated.unresolved().find((call) => call.part === 1)!;
    const partZero = gated.unresolved().find((call) => call.part === 0)!;
    partOne.resolve(standardAnswer(partOne.input));
    partZero.reject(
      new DomainError("conflict", "No AI connector could complete the request", {
        reason: "ai_unavailable",
      }),
    );

    await flushUntil(
      () =>
        gated.calls.filter((call) => partInfo(call.user).index === 0).length === 2 &&
        gated.unresolved().filter((call) => call.part === 0).length === 1,
    );
    const retry = gated.unresolved().find((call) => call.part === 0)!;
    retry.resolve(standardAnswer(retry.input));

    const result = await running;
    expect(gated.calls).toHaveLength(3);
    expect(
      gated.calls.filter((call) => partInfo(call.user).index === 0),
    ).toHaveLength(2);
    expect(result.rows.map((row) => row.concept)).toEqual(
      Array.from({ length: 25 }, (_, index) => `MOVIMIENTO ${String(index + 1).padStart(3, "0")}`),
    );
  });

  it("splits an invalid chunk in half and keeps the left half before the right", async () => {
    const gated = gatedGateway();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const running = extractTabularWithAi({
      format: "csv",
      bytes,
      currency: "EUR",
      rules: [],
      locale: "es",
      gateway: gated.gateway,
      selection: SELECTION,
    });

    await flushUntil(() => gated.pending.length === 2);
    const partOne = gated.unresolved().find((call) => call.part === 1)!;
    partOne.resolve(standardAnswer(partOne.input));

    const nextPartZero = async (): Promise<GatedCall> => {
      await flushUntil(() => gated.unresolved().filter((call) => call.part === 0).length === 1);
      return gated.unresolved().find((call) => call.part === 0)!;
    };
    const invalid = { statement: {}, movements: [], warnings: [] };

    const first = await nextPartZero();
    expect(first.rowCount).toBe(20);
    first.resolve(invalid);

    const retry = await nextPartZero();
    expect(retry.rowCount).toBe(20);
    retry.resolve(invalid);

    const left = await nextPartZero();
    expect(left.rowCount).toBe(10);
    left.resolve(standardAnswer(left.input));

    const right = await nextPartZero();
    expect(right.rowCount).toBe(10);
    right.resolve(standardAnswer(right.input));

    const result = await running;
    const partZeroRowCounts = gated.calls
      .filter((call) => partInfo(call.user).index === 0)
      .map((call) => parseChunkMovements(statementFromUser(call.user)).length);
    expect(partZeroRowCounts).toEqual([20, 20, 10, 10]);
    expect(result.rows.map((row) => row.concept)).toEqual(
      Array.from({ length: 25 }, (_, index) => `MOVIMIENTO ${String(index + 1).padStart(3, "0")}`),
    );
  });

  it("waits for in-flight chunks and throws when one chunk fails both attempts", async () => {
    const gated = gatedGateway();
    const bytes = new TextEncoder().encode(syntheticStatement(100));
    const running = extractTabularWithAi({
      format: "csv",
      bytes,
      currency: "EUR",
      rules: [],
      locale: "es",
      gateway: gated.gateway,
      selection: SELECTION,
    });

    await flushUntil(() => gated.pending.length === 5);
    const failure = new DomainError("conflict", "No AI connector could complete the request", {
      reason: "ai_unavailable",
    });
    const partZero = () => gated.unresolved().find((call) => call.part === 0)!;
    partZero().reject(failure);
    await flushUntil(
      () => gated.calls.filter((call) => partInfo(call.user).index === 0).length === 2,
    );
    partZero().reject(failure);
    await Promise.resolve();
    expect(gated.unresolved().some((call) => call.part !== 0)).toBe(true);

    for (const call of gated.unresolved()) call.resolve(standardAnswer(call.input));
    const error = await domainError(() => running);
    expect(error.code).toBe("conflict");
    expect(error.details).toMatchObject({ reason: "ai_unavailable" });
  });

  it("falls back to the deterministic parser with a warning when one chunk fails both attempts", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(100));
    const gated = gatedGateway();
    const running = extractStatement(
      deps(db, { gateway: gated.gateway }),
      csvInput("fallo-por-partes.csv", bytes),
    );

    await flushUntil(() => gated.pending.length === 5);
    const failure = new DomainError("conflict", "No AI connector could complete the request", {
      reason: "ai_unavailable",
    });
    const partZero = () => gated.unresolved().find((call) => call.part === 0)!;
    partZero().reject(failure);
    await flushUntil(
      () => gated.calls.filter((call) => partInfo(call.user).index === 0).length === 2,
    );
    partZero().reject(failure);
    const others = gated.unresolved();
    expect(others.length).toBeGreaterThan(0);
    for (const call of others) call.resolve(standardAnswer(call.input));

    const review = await running;
    expect(review.rows).toHaveLength(100);
    expect(review.warnings).toContain(DETERMINISTIC_FALLBACK_WARNING);
    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: null,
      model: null,
      prompt_version: null,
    });
  });

  it("batches a 380-row CaixaBank-like CSV and merges every movement, metadata, checksum and warnings", async () => {
    const { db } = fakeDb();
    const bytes = fixture("caixabank-380.csv");
    const fake = scriptedGateway((input) =>
      standardAnswer(input, {
        warningsFor: (index) =>
          index === 0 ? ["model note", "duplicate"] : index === 1 ? ["duplicate"] : [],
      }),
    );

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: CHUNKED_SELECTION }),
      csvInput("caixabank-380.csv", bytes),
    );

    const expectedCounts = [80, 80, 80, 80, 60];
    expect(fake.calls).toHaveLength(expectedCounts.length);
    const callsByPart = new Map<number, CompleteCall>();
    for (const call of fake.calls) {
      const { index, total } = partInfo(call.user);
      expect(total).toBe(5);
      expect(callsByPart.has(index)).toBe(false);
      callsByPart.set(index, call);
    }
    expect([...callsByPart.keys()].sort((left, right) => left - right)).toEqual([0, 1, 2, 3, 4]);
    for (const [index, call] of callsByPart) {
      expect(call.user).toContain(`This is part ${index + 1} of 5 of the statement.`);
      expect(call.user).toContain("in the exact order they appear in it");
      expect(call.user).toContain("do not reorder or reverse them");
      expect(call.user).toContain("never derive them from row balances");
      expect(call.user).toContain('available-balance header such as "Saldo disponible"');
      expect(call.user).toContain("return null when they are not literally labelled");
      const statement = statementFromUser(call.user);
      expect(statement).toContain("Titular;Persona de prueba");
      expect(statement).toContain("Concepto;Fecha;Importe;Saldo");
      expect(parseChunkMovements(statement)).toHaveLength(expectedCounts[index]!);
      expect(call.system).toMatch(/extractor/i);
      expect(call.jsonSchema).toMatchObject({ type: "object" });
    }

    const fixtureText = new TextDecoder().decode(bytes);
    const expectedRows = parseChunkMovements(fixtureText);
    expect(expectedRows).toHaveLength(380);
    const expectedIn = expectedRows
      .filter((row) => row.amountMinor > 0)
      .reduce((sum, row) => sum + row.amountMinor, 0);
    const expectedOut = expectedRows
      .filter((row) => row.amountMinor < 0)
      .reduce((sum, row) => sum + row.amountMinor, 0);

    expect(review.rows).toHaveLength(380);
    expect(review.row_count).toBe(380);
    expect(review.dropped_rows).toBe(0);
    expect(review.rows.every((row) => row.category_key === "food.groceries")).toBe(true);
    expect(review.rows.every((row) => row.confidence === "high")).toBe(true);
    expect(review.rows[0]!.concept).toBe("COMPRA TARJETA MERCADONA 001");
    expect(review.rows[379]!.concept).toBe("CAFÉ BAR 380");
    expect(review.rows[0]!.occurred_on).toBe("2026-09-01");
    expect(review.rows[379]!.occurred_on).toBe("2026-09-30");
    const concepts = review.rows.map((row) => row.concept);
    expect(concepts).toContain("PAGO CUOTA; SEPTIEMBRE");
    expect(concepts).toContain("COMPRA ONLINE\nTIENDA LOCAL");
    expect(concepts).toContain('PAGO "ESPECIAL"; TIENDA');
    expect(concepts).toContain("BIZUM ENVIADO A; ANA");

    expect(review.checksum.status).toBe("ok");
    expect(review.period_start).toBe("2026-09-01");
    expect(review.period_end).toBe("2026-09-30");
    expect(review.checksum.calculated.in_minor).toBe(expectedIn);
    expect(review.checksum.calculated.out_minor).toBe(expectedOut);
    expect(review.checksum.declared).toMatchObject({
      opening_balance_minor: 100000,
      closing_balance_minor: 139521,
      total_in_minor: null,
      total_out_minor: null,
      period_start: "2026-09-01",
      period_end: "2026-09-30",
    });
    expect(review.warnings).toEqual(["model note", "duplicate"]);
    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: CONNECTOR,
      model: "glm-5.3-flash",
      prompt_version: "finances.extract.v5",
      row_count: 380,
    });
  });

  it("derives the checksum from rows when parts report their own slice balances on a newest-first CaixaBank statement", async () => {
    const { db } = fakeDb();
    const bytes = fixture("caixabank-375.csv");
    const fake = scriptedGateway((input) => sliceDerivedAnswer(input));

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: CHUNKED_SELECTION }),
      csvInput("caixabank-375.csv", bytes),
    );

    const expectedCounts = [80, 80, 80, 80, 55];
    expect(fake.calls).toHaveLength(expectedCounts.length);
    const callsByPart = new Map<number, CompleteCall>();
    for (const call of fake.calls) {
      const { index, total } = partInfo(call.user);
      expect(total).toBe(5);
      expect(callsByPart.has(index)).toBe(false);
      callsByPart.set(index, call);
    }
    expect([...callsByPart.keys()].sort((left, right) => left - right)).toEqual([0, 1, 2, 3, 4]);
    for (const [index, call] of callsByPart) {
      expect(call.user).toContain(`This is part ${index + 1} of 5 of the statement.`);
      expect(call.user).toContain("in the exact order they appear in it");
      expect(call.user).toContain("do not reorder or reverse them");
      const statement = statementFromUser(call.user);
      expect(statement).toContain("Titular;Persona de prueba");
      expect(statement).toContain("Saldo disponible;462,76EUR");
      expect(statement).toContain("Concepto;Fecha;Importe;Saldo");
      expect(parseChunkMovements(statement)).toHaveLength(expectedCounts[index]!);
    }

    const fixtureText = new TextDecoder().decode(bytes);
    const expectedRows = parseChunkMovements(fixtureText);
    expect(expectedRows).toHaveLength(375);
    const expectedSum = expectedRows.reduce((sum, row) => sum + row.amountMinor, 0);
    expect(expectedSum).toBe(-3724);

    expect(review.rows).toHaveLength(375);
    expect(review.row_count).toBe(375);
    expect(review.dropped_rows).toBe(0);
    expect(review.rows[0]!.concept).toBe("COMPRA TARJETA MERCADONA 001");
    expect(review.rows[374]!.concept).toBe("COMPRA ONLINE 375");
    expect(review.rows.map((row) => row.occurred_on)).toEqual(
      [...review.rows.map((row) => row.occurred_on)].sort(),
    );
    expect(review.period_start).toBe("2026-09-01");
    expect(review.period_end).toBe("2026-09-25");
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum.declared).toMatchObject({
      opening_balance_minor: null,
      closing_balance_minor: null,
      total_in_minor: null,
      total_out_minor: null,
      period_start: "2026-09-01",
      period_end: "2026-09-25",
    });
    expect(review.checksum.opening_balance_minor).toBe(50000);
    expect(review.checksum.closing_balance_minor).toBe(46276);
    expect(review.checksum.closing_balance_minor! - review.checksum.opening_balance_minor!).toBe(
      expectedSum,
    );
    expect(review.checksum.calculated.sum_minor).toBe(expectedSum);
    expect(review.checksum.continuity).toEqual({ checked: 375, mismatches: 0, ok: true });
    expect(review.checksum.differences.balance).toBe(0);
    expect(review.checksum.differences).not.toHaveProperty("continuity_mismatches");
  });

  it("merges out-of-order completions of the descending CaixaBank statement in chunk order", async () => {
    const gated = gatedGateway();
    const bytes = fixture("caixabank-375.csv");
    const running = extractTabularWithAi({
      format: "csv",
      bytes,
      currency: "EUR",
      rules: [],
      locale: "es",
      gateway: gated.gateway,
      selection: CHUNKED_SELECTION,
    });

    await flushUntil(() => gated.pending.length === 5);
    for (const call of [...gated.pending].sort((left, right) => right.part - left.part)) {
      call.resolve(sliceDerivedAnswer(call.input));
      await Promise.resolve();
      await Promise.resolve();
    }

    const result = await running;
    expect(result.rows).toHaveLength(375);
    expect(result.rows[0]!.concept).toBe("COMPRA TARJETA MERCADONA 001");
    expect(result.rows[374]!.concept).toBe("COMPRA ONLINE 375");
    expect(result.rows.map((row) => row.occurred_on)).toEqual(
      [...result.rows.map((row) => row.occurred_on)].sort(),
    );
    expect(result.metadata).toMatchObject({
      opening_balance_minor: null,
      closing_balance_minor: null,
      total_in_minor: null,
      total_out_minor: null,
      period_start: "2026-09-01",
      period_end: "2026-09-25",
    });
  });

  it("keeps declared statement metadata that every part repeats and still catches a wrong declared balance", async () => {
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const declaredAnswer = (closing: number) => (input: CompleteCall): unknown => {
      const base = standardAnswer(input) as { movements: unknown[]; warnings: string[] };
      return {
        statement: {
          period_start: "2026-09-01",
          period_end: "2026-09-02",
          currency: "EUR",
          opening_balance_minor: 0,
          closing_balance_minor: closing,
          total_in_minor: 600,
          total_out_minor: -1300,
          bank_name: "CaixaBank",
          account_last4: "0000",
        },
        movements: base.movements,
        warnings: base.warnings,
      };
    };

    const okFake = scriptedGateway((input) => declaredAnswer(-700)(input));
    const ok = await extractStatement(
      deps(fakeDb().db, { gateway: okFake.gateway, selection: SELECTION }),
      csvInput("declarado.csv", bytes),
    );
    expect(okFake.calls).toHaveLength(2);
    expect(ok.checksum.status).toBe("ok");
    expect(ok.checksum.declared).toMatchObject({
      opening_balance_minor: 0,
      closing_balance_minor: -700,
      total_in_minor: 600,
      total_out_minor: -1300,
    });

    const wrongFake = scriptedGateway((input) => declaredAnswer(-800)(input));
    const mismatch = await extractStatement(
      deps(fakeDb().db, { gateway: wrongFake.gateway, selection: SELECTION }),
      csvInput("declarado-malo.csv", bytes),
    );
    expect(wrongFake.calls).toHaveLength(2);
    expect(mismatch.checksum.status).toBe("mismatch");
    expect(mismatch.checksum.declared).toMatchObject({
      opening_balance_minor: 0,
      closing_balance_minor: -800,
      total_in_minor: 600,
      total_out_minor: -1300,
    });
    expect(mismatch.checksum.differences.balance).toBe(100);
    expect(mismatch.checksum.continuity).toEqual({ checked: 25, mismatches: 0, ok: true });
  });

  it("keeps a small statement at exactly one call without part instructions", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(5));
    const fake = scriptedGateway((input) => standardAnswer(input));

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: CHUNKED_SELECTION }),
      csvInput("pequeno.csv", bytes),
    );

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.user).not.toContain("This is part");
    expect(fake.calls[0]!.user).not.toContain("in the exact order they appear in it");
    expect(fake.calls[0]!.user).not.toContain("do not reorder or reverse them");
    expect(fake.calls[0]!.user).not.toContain("Saldo disponible");
    expect(review.rows).toHaveLength(5);
    expect(review.checksum.status).toBe("ok");
  });

  it("retries a chunk once after a transient provider failure", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const attempts = new Map<number, number>();
    const fake = scriptedGateway((input) => {
      const part = partInfo(input.user).index;
      const attempt = (attempts.get(part) ?? 0) + 1;
      attempts.set(part, attempt);
      if (part === 0 && attempt === 1) {
        throw new DomainError("conflict", "No AI connector could complete the request", {
          reason: "ai_unavailable",
        });
      }
      return standardAnswer(input);
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("veinticinco.csv", bytes),
    );

    expect(fake.calls).toHaveLength(3);
    expect(fake.calls.filter((call) => partInfo(call.user).index === 0)).toHaveLength(2);
    expect(fake.calls.filter((call) => partInfo(call.user).index === 1)).toHaveLength(1);
    expect(review.rows).toHaveLength(25);
    expect(review.rows[0]!.concept).toBe("MOVIMIENTO 001");
    expect(review.rows[24]!.concept).toBe("MOVIMIENTO 025");
    expect(review.warnings).toEqual([]);
  });

  it("retries an invalid chunk once and succeeds when the answer is valid", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const attempts = new Map<number, number>();
    const fake = scriptedGateway((input) => {
      const part = partInfo(input.user).index;
      const attempt = (attempts.get(part) ?? 0) + 1;
      attempts.set(part, attempt);
      if (part === 0 && attempt === 1) return { statement: {}, movements: [], warnings: [] };
      return standardAnswer(input);
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("veinticinco.csv", bytes),
    );

    expect(fake.calls).toHaveLength(3);
    expect(fake.calls.filter((call) => partInfo(call.user).index === 0)).toHaveLength(2);
    expect(fake.calls.filter((call) => partInfo(call.user).index === 1)).toHaveLength(1);
    expect(review.rows).toHaveLength(25);
    expect(review.dropped_rows).toBe(0);
  });

  it("splits an invalid chunk in half when the same-chunk retry is also invalid", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const fake = scriptedGateway((input) => {
      const rows = parseChunkMovements(statementFromUser(input.user));
      if (rows.length === 20) return { statement: {}, movements: [], warnings: [] };
      return standardAnswer(input);
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("veinticinco.csv", bytes),
    );

    expect(fake.calls).toHaveLength(5);
    expect(review.rows).toHaveLength(25);
    expect(review.rows.map((row) => row.concept)).toEqual(
      Array.from({ length: 25 }, (_, index) => `MOVIMIENTO ${String(index + 1).padStart(3, "0")}`),
    );
    expect(review.checksum.status).toBe("ok");
  });

  it("normalises newest-first rows across chunk boundaries", async () => {
    const { db } = fakeDb();
    const lines = syntheticStatement(25).trimEnd().split("\n");
    const [header, ...rows] = lines;
    const descending = `${[header, ...rows.reverse()].join("\n")}\n`;
    const fake = scriptedGateway((input) => {
      const answer = standardAnswer(input) as {
        statement: Record<string, unknown>;
        movements: Array<Record<string, unknown>>;
        warnings: string[];
      };
      return {
        ...answer,
        statement: {
          ...answer.statement,
          period_start: null,
          period_end: null,
          opening_balance_minor: null,
          closing_balance_minor: null,
        },
      };
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("descendente.csv", new TextEncoder().encode(descending)),
    );

    expect(fake.calls).toHaveLength(2);
    expect(review.rows.map((row) => row.concept)).toEqual(
      Array.from({ length: 25 }, (_, index) => `MOVIMIENTO ${String(index + 1).padStart(3, "0")}`),
    );
    expect(review.checksum.status).toBe("ok");
  });

  it("aggregates dropped invalid rows and keeps warning semantics across chunks", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const fake = scriptedGateway((input) => {
      const answer = standardAnswer(input) as {
        statement: Record<string, unknown>;
        movements: Array<Record<string, unknown>>;
        warnings: string[];
      };
      const invalid = { ...answer.movements[0]!, occurred_on: "not-a-date" };
      return { ...answer, movements: [...answer.movements, invalid] };
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("veinticinco.csv", bytes),
    );

    expect(review.rows).toHaveLength(25);
    expect(review.dropped_rows).toBe(2);
    expect(review.warnings).toEqual(["ai_rows_dropped:2"]);
  });

  it("rejects chunks that disagree on the statement currency", async () => {
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const fake = scriptedGateway((input) => {
      const answer = standardAnswer(input) as {
        statement: Record<string, unknown>;
        movements: Array<Record<string, unknown>>;
        warnings: string[];
      };
      const { index } = partInfo(input.user);
      return {
        ...answer,
        statement: { ...answer.statement, currency: index === 1 ? "USD" : "EUR" },
      };
    });

    const error = await domainError(() =>
      extractTabularWithAi({
        format: "csv",
        bytes,
        currency: "EUR",
        rules: [],
        locale: "es",
        gateway: fake.gateway,
        selection: SELECTION,
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({
      reason: "ai_invalid_output",
      stage: "chunk_currency",
    });
  });

  it("falls back to the deterministic parser when a chunk keeps failing", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(25));
    const fake = scriptedGateway(() => {
      throw new DomainError("conflict", "No AI connector could complete the request", {
        reason: "ai_unavailable",
      });
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway }),
      csvInput("veinticinco.csv", bytes),
    );

    expect(fake.calls).toHaveLength(4);
    expect(
      fake.calls.map((call) => partInfo(call.user).index).sort((left, right) => left - right),
    ).toEqual([0, 0, 1, 1]);
    expect(review.rows).toHaveLength(25);
    expect(review.warnings).toContain(DETERMINISTIC_FALLBACK_WARNING);
    expect(tokenPayload(review.review_token)).toMatchObject({
      connector_id: null,
      model: null,
      prompt_version: null,
    });
  });

  it("fails cleanly over MAX_AI_MOVEMENTS and leaves the deterministic fallback to the service", async () => {
    const { db } = fakeDb();
    const bytes = new TextEncoder().encode(syntheticStatement(MAX_AI_MOVEMENTS + 1));
    const fake = scriptedGateway((input) => standardAnswer(input));

    const error = await domainError(() =>
      extractTabularWithAi({
        format: "csv",
        bytes,
        currency: "EUR",
        rules: [],
        locale: "es",
        gateway: fake.gateway,
        selection: CHUNKED_SELECTION,
      }),
    );
    expect(error.code).toBe("validation_failed");
    expect(error.details).toMatchObject({
      reason: "ai_invalid_output",
      stage: "movements_limit",
      max: MAX_AI_MOVEMENTS,
    });

    const review = await extractStatement(
      deps(db, { gateway: fake.gateway, selection: CHUNKED_SELECTION }),
      csvInput("demasiado-grande.csv", bytes),
    );
    expect(fake.calls).toHaveLength(0);
    expect(review.rows).toHaveLength(MAX_AI_MOVEMENTS + 1);
    expect(review.warnings).toContain(DETERMINISTIC_FALLBACK_WARNING);
  });
});
