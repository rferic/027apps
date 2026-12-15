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
  ParsedStatement,
  StatementMetadata,
} from "./types";

/**
 * Scanned/image PDF path (spec §8): the module owns the prompt, the exact
 * output schema, the zod validation and the review; the Core gateway owns the
 * provider, the key, the fallback and `ai_usage`. The document is attached to
 * the call and never stored, and neither is the model's raw answer: it is
 * validated, used to build the review and discarded with the request.
 *
 * A row the model returns that does not validate is dropped and counted. It is
 * never repaired silently; an unknown category is the one explicit exception
 * (spec §8.3): it becomes `null` (uncategorised) and lowers confidence.
 */

export const FINANCES_PROMPT_VERSION = "finances.extract.v1";

const CATALOGUE_KEYS = new Set(FINANCES_CATEGORIES.map((category) => category.key));

export const NATURE_VALUES = ["one_off", "subscription", "refund", "fee", "transfer"] as const;
export const RECURRING_VALUES = ["yes", "no"] as const;
export const COST_TYPE_VALUES = ["fixed", "variable"] as const;

const nullableInteger = { type: ["integer", "null"] as const };
const nullableString = { type: ["string", "null"] as const };

/**
 * Shared zod shape of the fields the model may propose (spec §8.3). Both the
 * scanned-PDF extraction and the CSV/XLSX classification proposals validate
 * with this shape so the allowed domains never drift apart.
 */
export const proposalAttributeShape = {
  category_key: z.string().nullable().optional(),
  nature: z.enum(NATURE_VALUES).nullable().optional(),
  recurring: z.enum(RECURRING_VALUES).nullable().optional(),
  cost_type: z.enum(COST_TYPE_VALUES).nullable().optional(),
  model_estimate: z.number().min(0).max(1).nullable().optional(),
} as const;

/**
 * Resolves one raw model category against the closed catalogue (spec §8.3):
 * empty becomes `null` silently, an unknown key becomes `null` and is flagged
 * so the review lowers confidence instead of guessing.
 */
export function resolveProposedCategory(rawCategory: string | null | undefined): {
  category_key: string | null;
  unknown_category: boolean;
} {
  const raw = rawCategory?.trim() ?? "";
  if (raw === "") return { category_key: null, unknown_category: false };
  if (CATALOGUE_KEYS.has(raw)) return { category_key: raw, unknown_category: false };
  return { category_key: null, unknown_category: true };
}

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
}

/** The extraction prompt (spec §8.2): role, sign, dates, closed catalogue and domains. */
export function buildStatementPrompt(input: StatementPromptInput): { system: string; user: string } {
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
      "You are a bank-statement movement extractor, not a classifier. Read the attached PDF and " +
      "return only the JSON object required by the schema. Money is signed integer minor units: " +
      "negative for money out (debit), positive for money in (credit). Dates are ISO calendar " +
      "days (YYYY-MM-DD). Never invent a movement, an amount or a value; if a total, balance or " +
      "field is not in the statement, return null. Omit any full IBAN: at most the last four " +
      "characters of the account may be returned. The category_key must be one of the closed " +
      "catalogue keys or null; do not invent a key. Only propose nature, recurring and cost_type " +
      "from their domains; never propose beneficiary, reimbursable or an envelope.",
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
      "Read the attached statement PDF and return every movement you can read, plus the " +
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
  concept: z.string(),
  ...proposalAttributeShape,
});

const envelopeSchema = z.object({
  statement: statementSchema,
  movements: z.array(z.unknown()).min(1),
  warnings: z.array(z.string()).optional(),
});

export interface AiAnswerMetadata {
  connectorId: string;
  model: string;
  promptVersion?: string;
}

function invalidOutput(details: Record<string, unknown> = {}): DomainError {
  return new DomainError("validation_failed", "The AI answer is not a valid statement", {
    reason: "ai_invalid_output",
    ...details,
  });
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
 * the readable rows still form the review.
 */
export function parseAiStatementAnswer(
  raw: unknown,
  meta: AiAnswerMetadata,
): ParsedStatement {
  const parsedEnvelope = envelopeSchema.safeParse(raw);
  if (!parsedEnvelope.success) throw invalidOutput({ stage: "envelope" });

  const statement = parsedEnvelope.data.statement;
  if (
    statement.period_start !== undefined &&
    statement.period_start !== null &&
    statement.period_end !== undefined &&
    statement.period_end !== null &&
    statement.period_start > statement.period_end
  ) {
    throw invalidOutput({ stage: "period" });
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
  const rowErrors: ParsedStatement["row_errors"] = [];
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
    const { category_key: category, unknown_category: unknownCategory } =
      resolveProposedCategory(movement.category_key);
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

  if (rows.length === 0) throw invalidOutput({ stage: "movements", dropped_rows: dropped });

  const warnings = [...(parsedEnvelope.data.warnings ?? [])];
  if (dropped > 0) warnings.push(`ai_rows_dropped:${dropped}`);

  return {
    format: "pdf",
    delimiter: null,
    encoding: null,
    profile: null,
    profile_detected: false,
    rows: chronologicalRows(rows),
    metadata,
    row_errors: rowErrors,
    parse_ambiguous: false,
    warnings,
    dropped_rows: dropped,
    ocr_used: true,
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
  });
}
