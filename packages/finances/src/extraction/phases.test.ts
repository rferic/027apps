import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { AiModelSelection, AiSelection } from "@027apps/core/ai/gateway.js";
import { splitCsvRows } from "./csv";
import { MAX_AI_MOVEMENTS } from "./pdf-ai";
import {
  completeExtraction,
  createExtractionPlan,
  extractStatementPart,
  MAX_PART_TEXT_BYTES,
  type ExtractionPhaseDeps,
  type ExtractionPlanResponse,
} from "./phases";
import {
  canonicalJson,
  deriveExtractionKey,
  EXTRACTION_PART_TOKEN_CONTEXT,
  EXTRACTION_PLAN_TOKEN_CONTEXT,
  sha256Hex,
  verifyPartToken,
  verifyPlanToken,
} from "./phase-token";
import { extractStatement, type ExtractionDeps } from "./service";
import { aiRowsPerChunk, splitStatementForAi } from "./tabular-ai";
import { extractStatement as legacyExtract } from "./service";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string): Uint8Array => readFileSync(resolve(FIXTURES, name));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "33333333-3333-4333-8333-111111111111";
const USER = "44444444-4444-4444-8444-111111111111";
const OTHER_USER = "44444444-4444-4444-8444-222222222222";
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

function fakeDb(options: { role?: string | null; rules?: Record<string, unknown>[] } = {}) {
  const role = options.role === undefined ? "owner" : options.role;
  const statements: Array<{ sql: string; params: unknown[] }> = [];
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
        return { rows: [{ id: BANK, currency: "EUR", import_profile: null }] };
      }
      if (sql.includes("from module_finances.rules")) return { rows: options.rules ?? [] };
      if (sql.includes("from module_finances.concept_patterns")) return { rows: [] };
      if (sql.includes("from module_finances.movements")) return { rows: [] };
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
  maxInputTokens: 128000,
  maxOutputTokens: 16000,
};
const SELECTION: AiSelection = { primary: SELECTED_MODEL, fallbacks: [] };

interface CompleteCall {
  moduleKey: string;
  operation: string;
  selection: AiSelection;
  system: string;
  user: string;
  jsonSchema: unknown;
}

function gateway(handler: (input: CompleteCall, callIndex: number) => unknown) {
  const calls: CompleteCall[] = [];
  return {
    calls,
    gateway: {
      complete: async (input: CompleteCall) => {
        calls.push(input);
        const value = handler(input, calls.length - 1);
        if (value instanceof Error) throw value;
        return {
          json: value,
          connectorId: CONNECTOR,
          model: "gpt-4.1-mini",
          usage: { inputTokens: 500, outputTokens: 120, costMicros: 440 },
        };
      },
    },
  };
}

function statementFromUser(user: string): string {
  const start = user.indexOf("<statement>\n");
  const end = user.lastIndexOf("\n</statement>");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return user.slice(start + "<statement>\n".length, end);
}

function partInfo(user: string): { index: number; total: number } {
  const match = /This is part (\d+) of (\d+) of the statement/.exec(user);
  if (!match) return { index: 0, total: 1 };
  return { index: Number(match[1]) - 1, total: Number(match[2]) };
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

function parseChunkMovements(statement: string) {
  const rows = splitCsvRows(statement, ";");
  const headerIndex = rows.findIndex(
    (cells) =>
      cells.some((cell) => cell.toLowerCase() === "concepto") &&
      cells.some((cell) => cell.toLowerCase() === "fecha"),
  );
  return rows.slice(headerIndex + 1).map((cells) => ({
    concept: cells[0] ?? "",
    date: cells[1] ?? "",
    amountMinor: moneyToMinor(cells[2] ?? ""),
    balanceMinor: moneyToMinor(cells[3] ?? ""),
  }));
}

/** Simulates a model reading one chunk: movements and per-part metadata. */
function standardAnswer(input: CompleteCall): unknown {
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
    warnings: [],
  };
}

/** Simulates a chunk answer that derives metadata from its own slice. */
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

function phaseDeps(db: QueryClient, overrides: Partial<ExtractionPhaseDeps> = {}): ExtractionPhaseDeps {
  return {
    db,
    now: () => NOW,
    settingsEncryptionKey: MASTER_KEY,
    ...overrides,
  };
}

function aiDeps(
  db: QueryClient,
  handler: (input: CompleteCall, callIndex: number) => unknown,
  overrides: Partial<ExtractionDeps> = {},
) {
  const fake = gateway(handler);
  const deps: ExtractionDeps = {
    db,
    now: () => NOW,
    settingsEncryptionKey: MASTER_KEY,
    gateway: fake.gateway,
    selection: SELECTION,
    ocrEnabled: true,
    locale: "es",
    ...overrides,
  };
  return { deps, calls: fake.calls };
}

function planInput(bytes: Uint8Array, name = "extracto.csv", mime = "text/csv") {
  return {
    accountId: ACCOUNT,
    bankAccountId: BANK,
    userId: USER,
    file: { bytes, name, mime },
    locale: "es",
    selection: SELECTION,
    ocrEnabled: true,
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

async function planChunked(bytes: Uint8Array, name = "extracto.csv", mime = "text/csv") {
  const { db } = fakeDb();
  const plan = await createExtractionPlan(phaseDeps(db), planInput(bytes, name, mime));
  if (plan.mode !== "chunked") throw new Error("expected chunked plan");
  return plan;
}

async function runAllParts(
  deps: ExtractionDeps,
  plan: Extract<ExtractionPlanResponse, { mode: "chunked" }>,
) {
  const parts = [];
  for (const chunk of plan.chunks) {
    const part = await extractStatementPart(deps, {
      planToken: plan.plan_token,
      index: chunk.index,
      text: chunk.text,
      userId: USER,
    });
    parts.push({ index: part.index, outcome: part.outcome, partToken: part.part_token });
  }
  return parts;
}

describe("stateless extraction plan", () => {
  it("builds the exact chunk plan for the 380-row fixture without writing anything", async () => {
    const bytes = fixture("caixabank-380.csv");
    const { db, statements } = fakeDb();
    const plan = await createExtractionPlan(phaseDeps(db), planInput(bytes));
    expect(plan.mode).toBe("chunked");
    if (plan.mode !== "chunked") return;

    const text = new TextDecoder().decode(bytes);
    const expected = splitStatementForAi({
      text,
      format: "csv",
      rowsPerChunk: aiRowsPerChunk(SELECTED_MODEL.maxOutputTokens),
    });
    expect(expected.chunks).toHaveLength(5);
    expect(plan.chunk_count).toBe(5);
    expect(plan.chunks.map((chunk) => chunk.index)).toEqual([0, 1, 2, 3, 4]);
    expect(plan.chunks.map((chunk) => chunk.text)).toEqual(expected.chunks.map((chunk) => chunk.text));

    const planKey = deriveExtractionKey(MASTER_KEY, EXTRACTION_PLAN_TOKEN_CONTEXT)!;
    const payload = verifyPlanToken(plan.plan_token, planKey, { now: NOW });
    expect(payload.extraction_id).toBe(plan.extraction_id);
    expect(payload.user_id).toBe(USER);
    expect(payload.account_id).toBe(ACCOUNT);
    expect(payload.bank_account_id).toBe(BANK);
    expect(payload.format).toBe("csv");
    expect(payload.currency).toBe("EUR");
    expect(payload.locale).toBe("es");
    expect(payload.chunk_count).toBe(5);
    expect(payload.chunk_hashes).toHaveLength(5);
    expect(plan.expires_at).toBe("2026-11-09T10:00:00.000Z");
    expect(statements.every((entry) => /^\s*select\b/i.test(entry.sql))).toBe(true);
  });

  it("answers mode single for PDFs, XLSX without AI and statements too big to send back", async () => {
    const { db } = fakeDb();
    const pdf = await createExtractionPlan(phaseDeps(db), planInput(fixture("statement-text.pdf"), "extracto.pdf", "application/pdf"));
    expect(pdf).toEqual({ mode: "single" });

    const noAi = await createExtractionPlan(phaseDeps(db), {
      ...planInput(fixture("caixabank-380.csv")),
      selection: null,
    });
    expect(noAi).toEqual({ mode: "single" });
    const ocrOff = await createExtractionPlan(phaseDeps(db), {
      ...planInput(fixture("caixabank-380.csv")),
      ocrEnabled: false,
    });
    expect(ocrOff).toEqual({ mode: "single" });

    const xlsx = await createExtractionPlan(
      phaseDeps(db),
      planInput(fixture("statement.xlsx"), "extracto.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    );
    expect(xlsx.mode).toBe("chunked");
  });

  it("rejects an oversized part chunk plan with mode single", async () => {
    const { db } = fakeDb();
    const longConcept = "X".repeat(9000);
    const lines = ["Concepto;Fecha;Importe;Saldo"];
    for (let index = 0; index < 80; index += 1) {
      lines.push(`${longConcept};01/09/2026;-1.00;1.00`);
    }
    const text = `${lines.join("\n")}\n`;
    expect(Buffer.byteLength(text, "utf8")).toBeGreaterThan(MAX_PART_TEXT_BYTES);
    const plan = await createExtractionPlan(phaseDeps(db), planInput(new TextEncoder().encode(text)));
    expect(plan).toEqual({ mode: "single" });
  });

  it("checks the file size and the movements limit as the legacy extraction does", async () => {
    const { db } = fakeDb();
    const tooLarge = await domainError(() =>
      createExtractionPlan(phaseDeps(db), {
        ...planInput(new Uint8Array([1, 2, 3])),
        maxFileBytes: 2,
      }),
    );
    expect(tooLarge.code).toBe("payload_too_large");
    expect(tooLarge.details).toMatchObject({ reason: "file_too_large" });

    const overLimit = await domainError(() =>
      createExtractionPlan(phaseDeps(db), planInput(new TextEncoder().encode(syntheticStatement(MAX_AI_MOVEMENTS + 1)))),
    );
    expect(overLimit.code).toBe("validation_failed");
    expect(overLimit.details).toMatchObject({ reason: "ai_invalid_output", stage: "movements_limit" });
  });

  it("fails closed when the signing key is missing or malformed and rejects tampered tokens", async () => {
    const { db } = fakeDb();
    const missing = await domainError(() =>
      createExtractionPlan({ db, settingsEncryptionKey: "not-base64-32" }, planInput(fixture("caixabank-380.csv"))),
    );
    expect(missing.code).toBe("internal");
    expect(missing.details).toMatchObject({ reason: "review_token_unavailable" });

    const plan = await planChunked(fixture("caixabank-380.csv"));
    const { deps } = aiDeps(db, () => ({}));
    const wrongKey = await domainError(() =>
      extractStatementPart(
        { ...deps, settingsEncryptionKey: Buffer.alloc(32, 3).toString("base64") },
        { planToken: plan.plan_token, index: 0, text: plan.chunks[0]!.text, userId: USER },
      ),
    );
    expect(wrongKey.code).toBe("conflict");
    expect(wrongKey.details).toMatchObject({ reason: "extraction_token_invalid" });

    const tampered = `${plan.plan_token.slice(0, -2)}xx`;
    const invalid = await domainError(() =>
      extractStatementPart({ ...deps, now: () => NOW }, {
        planToken: tampered,
        index: 0,
        text: plan.chunks[0]!.text,
        userId: USER,
      }),
    );
    expect(invalid.details).toMatchObject({ reason: "extraction_token_invalid" });

    const expired = await domainError(() =>
      extractStatementPart({ ...deps, now: () => new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1000) }, {
        planToken: plan.plan_token,
        index: 0,
        text: plan.chunks[0]!.text,
        userId: USER,
      }),
    );
    expect(expired.code).toBe("conflict");
    expect(expired.details).toMatchObject({ reason: "extraction_expired" });
  });
});

describe("stateless extraction part", () => {
  it("interprets exactly one chunk and returns its outcome plus a signed part token", async () => {
    const { db } = fakeDb();
    const plan = await planChunked(fixture("caixabank-380.csv"));
    const { deps, calls } = aiDeps(db, (input) => standardAnswer(input));
    const chunk = plan.chunks[2]!;
    const part = await extractStatementPart(deps, {
      planToken: plan.plan_token,
      index: 2,
      text: chunk.text,
      userId: USER,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.operation).toBe("extract_statement");
    expect(calls[0]!.user).toContain("part 3 of 5");
    expect(statementFromUser(calls[0]!.user)).toBe(chunk.text);
    expect(part.index).toBe(2);
    expect(part.outcome.answers).toHaveLength(1);
    expect(part.outcome.answers[0]!.part.rows).toHaveLength(80);
    expect(part.expires_at).toBe("2026-11-09T10:00:00.000Z");

    const partKey = deriveExtractionKey(MASTER_KEY, EXTRACTION_PART_TOKEN_CONTEXT)!;
    const payload = verifyPartToken(part.part_token, partKey, { now: NOW });
    expect(payload.extraction_id).toBe(plan.extraction_id);
    expect(payload.index).toBe(2);
    expect(payload.chunk_hash).toBe(verifyPlanToken(plan.plan_token, deriveExtractionKey(MASTER_KEY, EXTRACTION_PLAN_TOKEN_CONTEXT)!, { now: NOW }).chunk_hashes[2]);
    expect(payload.outcome_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a tampered chunk, index, caller or plan and AI errors propagate", async () => {
    const { db } = fakeDb();
    const plan = await planChunked(fixture("caixabank-380.csv"));
    const { deps } = aiDeps(db, (input) => standardAnswer(input));

    const mismatch = await domainError(() =>
      extractStatementPart(deps, {
        planToken: plan.plan_token,
        index: 0,
        text: `${plan.chunks[0]!.text}\nTAMPERED`,
        userId: USER,
      }),
    );
    expect(mismatch.code).toBe("conflict");
    expect(mismatch.details).toMatchObject({ reason: "chunk_mismatch" });

    const badIndex = await domainError(() =>
      extractStatementPart(deps, {
        planToken: plan.plan_token,
        index: 5,
        text: plan.chunks[0]!.text,
        userId: USER,
      }),
    );
    expect(badIndex.code).toBe("validation_failed");
    expect(badIndex.details).toMatchObject({ reason: "chunk_index_invalid" });

    const otherCaller = await domainError(() =>
      extractStatementPart(deps, {
        planToken: plan.plan_token,
        index: 0,
        text: plan.chunks[0]!.text,
        userId: OTHER_USER,
      }),
    );
    expect(otherCaller.code).toBe("conflict");
    expect(otherCaller.details).toMatchObject({ reason: "forbidden" });

    const aiFailure = new DomainError("conflict", "No AI connector could complete the request", {
      reason: "ai_unavailable",
      last_code: "provider_error",
    });
    const { deps: failing, calls } = aiDeps(db, () => aiFailure);
    const propagated = await domainError(() =>
      extractStatementPart(failing, {
        planToken: plan.plan_token,
        index: 0,
        text: plan.chunks[0]!.text,
        userId: USER,
      }),
    );
    expect(propagated.code).toBe("conflict");
    expect(propagated.details).toMatchObject({ reason: "ai_unavailable" });
    expect(calls).toHaveLength(2);
  });

  it("keeps the retry and half-split semantics of a failing chunk", async () => {
    const { db } = fakeDb();
    const statement = syntheticStatement(4);
    const { deps } = aiDeps(
      db,
      (input, callIndex) => {
        if (callIndex < 2) return { statement: {}, movements: [], warnings: [] };
        const rows = splitCsvRows(statementFromUser(input.user), ";").slice(1).map((cells) => ({
          occurred_on: "2026-09-01",
          amount_minor: -100,
          balance_after_minor: null,
          concept: cells[0] ?? "MOVIMIENTO",
          category_key: "food.groceries",
          nature: "one_off",
          recurring: "no",
          cost_type: "variable",
          model_estimate: 0.9,
        }));
        return {
          statement: {
            period_start: "2026-09-01",
            period_end: "2026-09-01",
            currency: "EUR",
            opening_balance_minor: null,
            closing_balance_minor: null,
            total_in_minor: null,
            total_out_minor: null,
            bank_name: null,
            account_last4: null,
          },
          movements: rows,
          warnings: [],
        };
      },
    );
    const plan = await createExtractionPlan(
      phaseDeps(db),
      planInput(new TextEncoder().encode(statement)),
    );
    if (plan.mode !== "chunked") throw new Error("expected chunked");
    expect(plan.chunk_count).toBe(1);
    const part = await extractStatementPart(deps, {
      planToken: plan.plan_token,
      index: 0,
      text: plan.chunks[0]!.text,
      userId: USER,
    });
    expect(part.outcome.answers).toHaveLength(2);
    expect(part.outcome.answers.flatMap((answer) => answer.part.rows)).toHaveLength(4);
  });
});

describe("stateless extraction complete", () => {
  it("returns the exact same review as legacy extract for the same statement", async () => {
    const bytes = fixture("caixabank-380.csv");
    const rules = [rule()];
    const planDb = fakeDb({ rules }).db;
    const plan = await createExtractionPlan(phaseDeps(planDb), planInput(bytes));
    if (plan.mode !== "chunked") throw new Error("expected chunked plan");

    const partDb = fakeDb({ rules }).db;
    const { deps: partDeps } = aiDeps(partDb, (input) => standardAnswer(input));
    const parts = await runAllParts(partDeps, plan);

    let nextRow = 0;
    const legacyDb = fakeDb({ rules }).db;
    const legacy = await legacyExtract(
      {
        db: legacyDb,
        now: () => NOW,
        settingsEncryptionKey: MASTER_KEY,
        gateway: gateway((input) => standardAnswer(input)).gateway,
        selection: SELECTION,
        ocrEnabled: true,
        locale: "es",
        createRowId: () => `00000000-0000-4000-8000-${String(nextRow++).padStart(12, "0")}`,
      },
      {
        accountId: ACCOUNT,
        bankAccountId: BANK,
        userId: USER,
        file: { bytes, name: "extracto.csv", mime: "text/csv" },
      },
    );
    nextRow = 0;
    const chunked = await completeExtraction(
      {
        db: fakeDb({ rules }).db,
        now: () => NOW,
        settingsEncryptionKey: MASTER_KEY,
        createRowId: () => `00000000-0000-4000-8000-${String(nextRow++).padStart(12, "0")}`,
      },
      { planToken: plan.plan_token, parts, userId: USER },
    );
    expect(chunked).toEqual(legacy);
    expect(chunked.row_count).toBe(380);
  });

  it("replaces damaged AI rows with the signed deterministic baseline and keeps proposals", async () => {
    const bytes = fixture("caixabank-380.csv");
    const plan = await planChunked(bytes);
    if (plan.mode !== "chunked") throw new Error("expected chunked plan");
    expect(plan.baseline?.rows).toHaveLength(380);
    const planKey = deriveExtractionKey(MASTER_KEY, EXTRACTION_PLAN_TOKEN_CONTEXT)!;
    const payload = verifyPlanToken(plan.plan_token, planKey, { now: NOW });
    expect(payload.baseline_hash).toBe(
      sha256Hex(canonicalJson(plan.baseline)),
    );

    const { deps } = aiDeps(fakeDb().db, (input) => {
      const answer = standardAnswer(input) as {
        statement: Record<string, unknown>;
        movements: Array<Record<string, unknown>>;
        warnings: string[];
      };
      // Misread one amount and duplicate one movement: the AI review would not
      // add up and would carry an extra row.
      const first = answer.movements[0]!;
      answer.movements[0] = { ...first, amount_minor: Number(first.amount_minor) * 10 };
      answer.movements.push({ ...first });
      return answer;
    });
    const parts = await runAllParts(deps, plan);

    const damaged = await completeExtraction(
      { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
      { planToken: plan.plan_token, parts, userId: USER },
    );
    expect(damaged.checksum.status).not.toBe("ok");

    const review = await completeExtraction(
      { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
      { planToken: plan.plan_token, parts, userId: USER, baseline: plan.baseline },
    );
    expect(review.rows).toHaveLength(380);
    expect(review.checksum.status).toBe("ok");
    expect(review.checksum.continuity.mismatches).toBe(0);
    expect(review.rows.every((row) => row.category_key === "food.groceries")).toBe(true);
  });

  it("rejects a tampered deterministic baseline", async () => {
    const plan = await planChunked(fixture("caixabank-380.csv"));
    if (plan.mode !== "chunked") throw new Error("expected chunked plan");
    const parts = await runAllParts(
      aiDeps(fakeDb().db, (input) => standardAnswer(input)).deps,
      plan,
    );
    const tampered = {
      ...plan.baseline!,
      rows: plan.baseline!.rows.map((entry, index) =>
        index === 0 ? { ...entry, amount_minor: entry.amount_minor + 1 } : entry,
      ),
    };
    const error = await domainError(() =>
      completeExtraction(
        { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
        { planToken: plan.plan_token, parts, userId: USER, baseline: tampered },
      ),
    );
    expect(error.details).toMatchObject({ reason: "chunk_mismatch" });
  });

  it("completes the newest-first 375-row CaixaBank fixture with an ok checksum despite per-part slice metadata", async () => {
    const bytes = fixture("caixabank-375.csv");
    const plan = await planChunked(bytes, "caixabank-375.csv");
    expect(plan.mode).toBe("chunked");
    if (plan.mode !== "chunked") return;
    expect(plan.chunk_count).toBe(5);
    expect(plan.chunks.map((chunk) => chunk.index)).toEqual([0, 1, 2, 3, 4]);

    const { deps, calls } = aiDeps(fakeDb().db, (input) => sliceDerivedAnswer(input));
    const parts = await runAllParts(deps, plan);
    expect(calls).toHaveLength(5);
    for (const call of calls) {
      expect(call.user).toContain("This is part ");
      expect(call.user).toContain("in the exact order they appear in it");
      expect(call.user).toContain("do not reorder or reverse them");
      expect(call.user).toContain("never derive them from row balances");
    }

    const review = await completeExtraction(
      { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
      { planToken: plan.plan_token, parts: [...parts].reverse(), userId: USER },
    );
    expect(review.rows).toHaveLength(375);
    expect(review.row_count).toBe(375);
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
    });
    expect(review.checksum.opening_balance_minor).toBe(50000);
    expect(review.checksum.closing_balance_minor).toBe(46276);
    expect(review.checksum.calculated.sum_minor).toBe(-3724);
    expect(review.checksum.continuity).toEqual({ checked: 375, mismatches: 0, ok: true });
    expect(review.checksum.differences.balance).toBe(0);
  });

  it("merges parts by index regardless of client order", async () => {
    const bytes = fixture("caixabank-380.csv");
    const plan = await planChunked(bytes);
    if (plan.mode !== "chunked") throw new Error("expected chunked plan");
    const { deps } = aiDeps(fakeDb().db, (input) => standardAnswer(input));
    const parts = await runAllParts(deps, plan);
    const shuffled = [...parts].reverse();

    const inOrder = await completeExtraction(
      { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
      { planToken: plan.plan_token, parts, userId: USER },
    );
    const reordered = await completeExtraction(
      { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY },
      { planToken: plan.plan_token, parts: shuffled, userId: USER },
    );
    expect(reordered.rows.map((row) => row.occurred_on)).toEqual(inOrder.rows.map((row) => row.occurred_on));
    expect(reordered.rows.map((row) => row.concept)).toEqual(inOrder.rows.map((row) => row.concept));
    expect(reordered.rows[0]!.row_id).not.toBe(inOrder.rows[0]!.row_id);
    expect({ ...reordered, rows: [] }).toEqual({ ...inOrder, rows: [] });
  });

  it("rejects missing, duplicate, forged, tampered and expired parts", async () => {
    const bytes = fixture("caixabank-380.csv");
    const plan = await planChunked(bytes);
    if (plan.mode !== "chunked") throw new Error("expected chunked plan");
    const { deps } = aiDeps(fakeDb().db, (input) => standardAnswer(input));
    const parts = await runAllParts(deps, plan);
    const completeDeps = { db: fakeDb().db, now: () => NOW, settingsEncryptionKey: MASTER_KEY };

    const missing = await domainError(() =>
      completeExtraction(completeDeps, { planToken: plan.plan_token, parts: parts.slice(1), userId: USER }),
    );
    expect(missing.code).toBe("validation_failed");
    expect(missing.details).toMatchObject({ reason: "parts_incomplete" });

    const duplicate = await domainError(() =>
      completeExtraction(completeDeps, {
        planToken: plan.plan_token,
        parts: [parts[0]!, ...parts.slice(0, parts.length - 1)],
        userId: USER,
      }),
    );
    expect(duplicate.code).toBe("validation_failed");
    expect(duplicate.details).toMatchObject({ reason: "parts_invalid" });

    const forged = await domainError(() =>
      completeExtraction(completeDeps, {
        planToken: plan.plan_token,
        parts: parts.map((part, index) =>
          index === 0 ? { ...part, partToken: `${part.partToken.slice(0, -2)}xx` } : part,
        ),
        userId: USER,
      }),
    );
    expect(forged.code).toBe("conflict");
    expect(forged.details).toMatchObject({ reason: "extraction_token_invalid" });

    const tampered = await domainError(() =>
      completeExtraction(completeDeps, {
        planToken: plan.plan_token,
        parts: parts.map((part, index) => {
          if (index !== 0) return part;
          const outcome = structuredClone(part.outcome);
          outcome.answers[0]!.part.rows[0]!.concept = "TAMPERED";
          return { ...part, outcome };
        }),
        userId: USER,
      }),
    );
    expect(tampered.code).toBe("conflict");
    expect(tampered.details).toMatchObject({ reason: "chunk_mismatch" });

    const expired = await domainError(() =>
      completeExtraction(
        { ...completeDeps, now: () => new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1000) },
        { planToken: plan.plan_token, parts, userId: USER },
      ),
    );
    expect(expired.code).toBe("conflict");
    expect(expired.details).toMatchObject({ reason: "extraction_expired" });

    const wrongCaller = await domainError(() =>
      completeExtraction(completeDeps, { planToken: plan.plan_token, parts, userId: OTHER_USER }),
    );
    expect(wrongCaller.code).toBe("conflict");
    expect(wrongCaller.details).toMatchObject({ reason: "forbidden" });
  });

  it("legacy deterministic switch skips AI and marks the review with deterministic_fallback", async () => {
    const { calls } = aiDeps(fakeDb().db, () => standardAnswer);
    const review = await extractStatement(
      {
        db: fakeDb().db,
        now: () => NOW,
        settingsEncryptionKey: MASTER_KEY,
        gateway: calls.length === 0 ? aiDeps(fakeDb().db, () => standardAnswer).deps.gateway : undefined,
        selection: SELECTION,
        ocrEnabled: true,
        locale: "es",
      },
      {
        accountId: ACCOUNT,
        bankAccountId: BANK,
        userId: USER,
        file: { bytes: fixture("caixabank-380.csv"), name: "extracto.csv", mime: "text/csv" },
        deterministicOnly: true,
      },
    );
    expect(review.warnings).toContain("deterministic_fallback");
    expect(review.row_count).toBe(380);
  });
});
