import { z } from "zod";
import type { AiGateway, AiSelection } from "@027apps/core/ai/gateway.js";
import { DomainError } from "@027apps/core/errors.js";
import { FINANCES_CATEGORIES } from "../catalogue.generated";
import type { CostType, Nature, Recurring, Rule } from "../rules";
import { parseDateText } from "./cells";
import { chronologicalRows } from "./order";
import type {
  AiRowProposal,
  ParsedRow,
  ParsedRowError,
  ParsedStatement,
  StatementMetadata,
} from "./types";

/**
 * AI extraction path (spec §8): the module owns the prompt, the exact output
 * schema, the zod validation and the review; the Core gateway owns the
 * provider, the key, the fallback and `ai_usage`. A PDF document is attached
 * to the call when the model interprets a PDF; CSV/XLSX content is passed as
 * text. Neither the document nor the model's raw answer is stored: it is
 * validated, used to build the review and discarded with the request.
 *
 * A row the model returns that does not validate is dropped and counted. It is
 * never repaired silently; an unknown category is the one explicit exception
 * (spec §8.3): it becomes `null` (uncategorised) and lowers confidence.
 */

export const FINANCES_PROMPT_VERSION = "finances.extract.v4";
export const MAX_AI_MOVEMENTS = 500;

const CATALOGUE_KEYS = new Set(FINANCES_CATEGORIES.map((category) => category.key));

const NATURE_VALUES = ["one_off", "subscription", "refund", "fee", "transfer"] as const;
const RECURRING_VALUES = ["yes", "no"] as const;
const COST_TYPE_VALUES = ["fixed", "variable"] as const;

const nullableInteger = { type: ["integer", "null"] as const };
const nullableString = { type: ["string", "null"] as const };

/** The exact response schema of spec §8.3 (nullable fields included). */
export const STATEMENT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["statement", "movements", "warnings"],
  properties: {
    statement: {
      type: "object",
      additionalProperties: false,
      required: [
        "period_start",
        "period_end",
        "currency",
        "opening_balance_minor",
        "closing_balance_minor",
        "total_in_minor",
        "total_out_minor",
        "bank_name",
        "account_last4",
      ],
      properties: {
        period_start: nullableString,
        period_end: nullableString,
        currency: nullableString,
        opening_balance_minor: nullableInteger,
        closing_balance_minor: nullableInteger,
        total_in_minor: nullableInteger,
        total_out_minor: nullableInteger,
        bank_name: nullableString,
        account_last4: nullableString,
      },
    },
    movements: {
      type: "array",
      minItems: 1,
      maxItems: MAX_AI_MOVEMENTS,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "occurred_on",
          "amount_minor",
          "balance_after_minor",
          "concept",
          "category_key",
          "nature",
          "recurring",
          "cost_type",
          "model_estimate",
        ],
        properties: {
          occurred_on: { type: "string" },
          amount_minor: { type: "integer" },
          balance_after_minor: nullableInteger,
          concept: { type: "string" },
          category_key: nullableString,
          nature: { type: ["string", "null"], enum: [...NATURE_VALUES, null] },
          recurring: { type: ["string", "null"], enum: [...RECURRING_VALUES, null] },
          cost_type: { type: ["string", "null"], enum: [...COST_TYPE_VALUES, null] },
          model_estimate: { type: ["number", "null"] },
        },
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

export interface StatementPromptInput {
  locale: string;
  currency: string;
  rules: readonly Rule[];
  /** Where the statement is read from: an attached PDF or inline tabular text. */
  source?: "pdf" | "tabular";
}

/** The extraction prompt (spec §8.2): role, sign, dates, closed catalogue and domains. */
export function buildStatementPrompt(input: StatementPromptInput): { system: string; user: string } {
  const tabular = input.source === "tabular";
  const catalogue = FINANCES_CATEGORIES.map(
    (category) => `- ${category.key}: ${category.label} (${category.direction})`,
  ).join("\n");
  const learned = input.rules
    .filter((rule) => rule.active)
    .slice(0, 80)
    .map(
      (rule) =>
        `- "${rule.pattern}" -> ${rule.category_key}, ${rule.nature}, ${rule.recurring}, ${rule.cost_type}`,
    )
    .join("\n");

  return {
    system:
      "You are a bank-statement movement extractor, not a classifier. " +
      (tabular
        ? "Read the statement text in the user message"
        : "Read the attached PDF") +
      " and return only the JSON object required by the schema. The statement may come from " +
      "any bank: headers may be in any language, amounts may use a decimal comma or dot, " +
      "thousands separators, currency symbols or suffixes, dates may be dd/MM/yyyy or other " +
      "common date formats, and the file may include preamble and footer lines with movements " +
      "ordered newest-first or oldest-first. Read every movement in the statement and use the " +
      "statement period, currency, balances and totals when they are present. Money is signed " +
      "integer minor units: negative for money out (debit), positive for money in (credit). " +
      "Dates are ISO calendar days (YYYY-MM-DD). Never invent a movement, an amount or a value; " +
      "if a total, balance or field is not in the statement, return null. Omit any full IBAN: " +
      "at most the last four characters of the account may be returned. The category_key must " +
      "be one of the closed catalogue keys or null; do not invent a key. Only propose nature, " +
      "recurring and cost_type from their domains; never propose beneficiary, reimbursable or " +
      "an envelope. For every movement, set model_estimate to your own confidence from 0 to 1 " +
      "in the category_key and attributes you propose, based on how identifiable the merchant " +
      "or concept is; use your knowledge of merchants and brands and reason about what the " +
      "merchant is. Calibrate honestly: 0.9-1.0 for unmistakable well-known brands or " +
      "merchants (for example McDonald's, Netflix, Mercadona) or clear transfer and income " +
      "concepts; 0.6-0.85 for plausible but ambiguous concepts; 0.2-0.5 for rare, opaque or " +
      "ambiguous concepts; null when you propose no category or cannot judge. Uncertainty must " +
      "be honest: never reuse one fixed estimate for every movement.",
    user: [
      `Language for labels: ${input.locale}.`,
      `Statement currency: ${input.currency}.`,
      "Closed category catalogue (key: label (direction)):",
      catalogue,
      "Allowed attribute domains:",
      `- nature: ${NATURE_VALUES.join(", ")}`,
      `- recurring: ${RECURRING_VALUES.join(", ")}`,
      `- cost_type: ${COST_TYPE_VALUES.join(", ")}`,
      learned
        ? "Learned rules as a hint, never as truth:\n" + learned
        : "No learned rules are known for this account.",
      (tabular
        ? "Read the statement text included in this message and return every movement you can read, plus the "
        : "Read the attached statement PDF and return every movement you can read, plus the ") +
        "statement period, currency and any declared totals or balances.",
    ].join("\n"),
  };
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => parseDateText(value, "yyyy-MM-dd") === value, "invalid ISO date");

const statementSchema = z
  .object({
    period_start: isoDate.nullable().optional(),
    period_end: isoDate.nullable().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    opening_balance_minor: z.number().int().nullable().optional(),
    closing_balance_minor: z.number().int().nullable().optional(),
    total_in_minor: z.number().int().nullable().optional(),
    total_out_minor: z.number().int().nullable().optional(),
    bank_name: z.string().nullable().optional(),
    account_last4: z.string().max(4).nullable().optional(),
  });

const movementSchema = z.object({
  occurred_on: isoDate,
  amount_minor: z
    .number()
    .int()
    .refine((value) => value !== 0, "amount_minor must not be zero"),
  balance_after_minor: z.number().int().nullable().optional(),
  concept: z.string().max(300),
  category_key: z.string().nullable().optional(),
  nature: z.enum(NATURE_VALUES).nullable().optional(),
  recurring: z.enum(RECURRING_VALUES).nullable().optional(),
  cost_type: z.enum(COST_TYPE_VALUES).nullable().optional(),
  model_estimate: z.number().min(0).max(1).nullable().optional(),
});

const envelopeSchema = z.object({
  statement: statementSchema,
  movements: z.array(z.unknown()).min(1).max(MAX_AI_MOVEMENTS),
  warnings: z.array(z.string()).optional(),
});

export interface AiAnswerMetadata {
  connectorId: string;
  model: string;
  promptVersion?: string;
  /**
   * True only when the model read a scanned/image PDF without a text layer
   * (OCR/vision). AI interpretation of CSV/XLSX or text-layer PDFs is false.
   */
  ocrUsed?: boolean;
}

export function invalidAiOutput(details: Record<string, unknown> = {}): DomainError {
  return new DomainError("validation_failed", "The AI answer is not a valid statement", {
    reason: "ai_invalid_output",
    ...details,
  });
}

/** One validated model answer for a whole statement or a statement part. */
export interface ParsedAiStatementPart {
  /** Rows in the order the model returned them (not yet chronologically normalised). */
  rows: ParsedRow[];
  metadata: StatementMetadata;
  currency: string | null;
  bankName: string | null;
  accountLast4: string | null;
  /** Model-provided warnings only; dropped-row warnings are aggregated by the caller. */
  warnings: string[];
  rowErrors: ParsedRowError[];
  droppedRows: number;
  /** Number of raw movements in the answer, valid or dropped. */
  rawMovementCount: number;
}

function emptyMetadata(): StatementMetadata {
  return {
    opening_balance_minor: null,
    closing_balance_minor: null,
    total_in_minor: null,
    total_out_minor: null,
    period_start: null,
    period_end: null,
  };
}

/**
 * Validates one raw model answer with zod. The top-level shape being unusable
 * is `ai_invalid_output`; a bad movement is dropped, counted and reported, and
 * the readable rows still form the review. Rows keep the model's order so a
 * caller merging several parts can normalise the concatenation once.
 */
export function parseAiStatementPart(raw: unknown): ParsedAiStatementPart {
  const parsedEnvelope = envelopeSchema.safeParse(raw);
  if (!parsedEnvelope.success) throw invalidAiOutput({ stage: "envelope" });

  const statement = parsedEnvelope.data.statement;
  if (
    statement.period_start !== undefined &&
    statement.period_start !== null &&
    statement.period_end !== undefined &&
    statement.period_end !== null &&
    statement.period_start > statement.period_end
  ) {
    throw invalidAiOutput({ stage: "period" });
  }

  const metadata: StatementMetadata = {
    ...emptyMetadata(),
    opening_balance_minor: statement.opening_balance_minor ?? null,
    closing_balance_minor: statement.closing_balance_minor ?? null,
    total_in_minor: statement.total_in_minor ?? null,
    total_out_minor: statement.total_out_minor ?? null,
    period_start: statement.period_start ?? null,
    period_end: statement.period_end ?? null,
  };
  const statementCurrency = statement.currency ?? null;

  const rows: ParsedRow[] = [];
  const rowErrors: ParsedRowError[] = [];
  let dropped = 0;

  parsedEnvelope.data.movements.forEach((rawMovement, index) => {
    const parsedMovement = movementSchema.safeParse(rawMovement);
    if (!parsedMovement.success) {
      dropped += 1;
      rowErrors.push({ source_row: index + 1, reason: "invalid_ai_row" });
      return;
    }
    const movement = parsedMovement.data;
    const concept = movement.concept.trim();
    const emptyConcept = concept === "";
    const rawCategory = movement.category_key?.trim() ?? "";
    const category =
      rawCategory === "" ? null : CATALOGUE_KEYS.has(rawCategory) ? rawCategory : null;
    const unknownCategory = rawCategory !== "" && category === null;
    const proposal: AiRowProposal = {
      category_key: category,
      nature: (movement.nature ?? null) as Nature | null,
      recurring: (movement.recurring ?? null) as Recurring | null,
      cost_type: (movement.cost_type ?? null) as CostType | null,
    };

    rows.push({
      source_row: index + 1,
      occurred_on: movement.occurred_on,
      concept: emptyConcept ? "Sin concepto" : concept,
      amount_minor: movement.amount_minor,
      balance_after_minor: movement.balance_after_minor ?? null,
      currency: statementCurrency,
      proposal,
      model_estimate: movement.model_estimate ?? null,
      unknown_category: unknownCategory,
      empty_concept: emptyConcept,
    });
  });

  if (rows.length === 0) {
    throw invalidAiOutput({ stage: "movements", dropped_rows: dropped });
  }

  return {
    rows,
    metadata,
    currency: statementCurrency,
    bankName: statement.bank_name ?? null,
    accountLast4: statement.account_last4 ?? null,
    warnings: [...(parsedEnvelope.data.warnings ?? [])],
    rowErrors,
    droppedRows: dropped,
    rawMovementCount: parsedEnvelope.data.movements.length,
  };
}

/**
 * Validates one raw model answer with zod for a single-call path (PDF). The
 * top-level shape being unusable is `ai_invalid_output`; a bad movement is
 * dropped, counted and reported, and the readable rows still form the review.
 */
export function parseAiStatementAnswer(
  raw: unknown,
  meta: AiAnswerMetadata,
): ParsedStatement {
  const part = parseAiStatementPart(raw);
  const warnings = [...part.warnings];
  if (part.droppedRows > 0) warnings.push(`ai_rows_dropped:${part.droppedRows}`);

  return {
    format: "pdf",
    delimiter: null,
    encoding: null,
    profile: null,
    profile_detected: false,
    rows: chronologicalRows(part.rows),
    metadata: part.metadata,
    row_errors: part.rowErrors,
    parse_ambiguous: false,
    warnings,
    dropped_rows: part.droppedRows,
    ocr_used: meta.ocrUsed === true,
    ai: {
      connector_id: meta.connectorId,
      model: meta.model,
      prompt_version: meta.promptVersion ?? FINANCES_PROMPT_VERSION,
    },
  };
}

export interface ScannedPdfExtractionInput {
  file: { bytes: Uint8Array; name?: string | null; mime?: string | null };
  currency: string;
  rules: readonly Rule[];
  locale: string;
  gateway: Pick<AiGateway, "complete">;
  selection: AiSelection;
  /** True only when the PDF has no text layer and the model reads it as scanned OCR. */
  ocrUsed: boolean;
}

/** Calls the Core gateway with the PDF attached and turns its answer into review rows. */
export async function extractScannedPdf(input: ScannedPdfExtractionInput): Promise<ParsedStatement> {
  const prompt = buildStatementPrompt({
    locale: input.locale,
    currency: input.currency,
    rules: input.rules,
  });
  const completion = await input.gateway.complete({
    moduleKey: "finances",
    operation: "extract_statement",
    selection: input.selection,
    system: prompt.system,
    user: prompt.user,
    jsonSchema: STATEMENT_JSON_SCHEMA,
    file: {
      bytes: input.file.bytes,
      mime: "application/pdf",
      name: input.file.name ?? "statement.pdf",
    },
  });
  return parseAiStatementAnswer(completion.json, {
    connectorId: completion.connectorId,
    model: completion.model,
    promptVersion: FINANCES_PROMPT_VERSION,
    ocrUsed: input.ocrUsed,
  });
}
