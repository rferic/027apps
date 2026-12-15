import { z } from "zod";
import type { AiGateway, AiSelection } from "@027apps/core/ai/gateway.js";
import { DomainError } from "@027apps/core/errors.js";
import { FINANCES_CATEGORIES } from "../catalogue.generated";
import type { CostType, Nature, Recurring, Rule } from "../rules";
import {
  COST_TYPE_VALUES,
  NATURE_VALUES,
  RECURRING_VALUES,
  proposalAttributeShape,
  resolveProposedCategory,
} from "./pdf-ai";
import type { AiExtractionMetadata, ParsedRow } from "./types";

/**
 * Classification proposals for deterministic CSV/XLSX rows that no rule
 * matched (spec §7.2). The deterministic parser and the rule engine stay
 * authoritative: only unmatched, non-silenced rows are sent, rules always win
 * over any answer, and a failed or malformed model answer never fails the
 * import — the review keeps those rows unclassified and reports
 * `ai_classification_failed`. Only the compact row fields travel to the
 * provider; the statement file is never attached.
 */

export const CLASSIFY_PROMPT_VERSION = "finances.classify.v1";
export const CLASSIFY_OPERATION = "classify_movements";

/**
 * Bound on what one statement may send: at most 3 batches of 60 unmatched
 * rows (180 rows). Any unmatched row beyond the cap stays unclassified and is
 * reported as `ai_classification_truncated`, keeping cost and prompt size
 * predictable for very large statements.
 */
export const CLASSIFY_BATCH_SIZE = 60;
export const CLASSIFY_MAX_BATCHES = 3;

const nullableString = { type: ["string", "null"] as const };
const nullableNumber = { type: ["number", "null"] as const };

/** The exact response schema: one proposal per sent row, keyed by source row. */
export const CLASSIFICATION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["proposals"],
  properties: {
    proposals: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["row", "category_key", "nature", "recurring", "cost_type", "model_estimate"],
        properties: {
          row: { type: "integer" },
          category_key: nullableString,
          nature: { type: ["string", "null"], enum: [...NATURE_VALUES, null] },
          recurring: { type: ["string", "null"], enum: [...RECURRING_VALUES, null] },
          cost_type: { type: ["string", "null"], enum: [...COST_TYPE_VALUES, null] },
          model_estimate: nullableNumber,
        },
      },
    },
  },
} as const;

export interface ClassificationPromptRow {
  row: number;
  occurred_on: string;
  concept: string;
  amount_minor: number;
  direction: "debit" | "credit";
  currency: string;
}

export interface ClassificationPromptInput {
  locale: string;
  currency: string;
  rows: readonly ClassificationPromptRow[];
  rules: readonly Rule[];
}

/** The classification prompt: closed catalogue, attribute domains, compact unmatched rows. */
export function buildClassificationPrompt(input: ClassificationPromptInput): {
  system: string;
  user: string;
} {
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
      "You are a bank-statement movement classifier, not an extractor. You receive only the " +
      "JSON list of movements that no deterministic rule matched. Return only the JSON object " +
      "required by the schema: one proposal per row keyed by its row number. Money is signed " +
      "integer minor units: negative for money out (debit), positive for money in (credit). " +
      "The category_key must be one of the closed catalogue keys or null; do not invent a key. " +
      "Only propose nature, recurring and cost_type from their domains; never propose " +
      "beneficiary, reimbursable or an envelope. If unsure, return null instead of guessing.",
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
      "Unmatched movements (JSON, one object per row):",
      JSON.stringify(input.rows),
    ].join("\n"),
  };
}

const classificationEnvelopeSchema = z.object({
  proposals: z.array(z.unknown()),
});

const proposalItemSchema = z.object({
  row: z.number().int().positive(),
  ...proposalAttributeShape,
});

export interface ClassificationProposal {
  category_key: string | null;
  nature: Nature | null;
  recurring: Recurring | null;
  cost_type: CostType | null;
  model_estimate: number | null;
  unknown_category: boolean;
}

export interface ParsedClassificationAnswer {
  proposals: Map<number, ClassificationProposal>;
  dropped: number;
}

function invalidOutput(details: Record<string, unknown> = {}): DomainError {
  return new DomainError("validation_failed", "The AI classification answer is not valid", {
    reason: "ai_invalid_output",
    ...details,
  });
}

/**
 * Validates one raw classification answer with zod. An unusable envelope
 * throws `ai_invalid_output`; an individual malformed proposal is dropped and
 * counted, and the valid ones still apply. An unknown category becomes `null`
 * and is flagged, exactly like the scanned-PDF path (spec §8.3).
 */
export function parseClassificationAnswer(raw: unknown): ParsedClassificationAnswer {
  const envelope = classificationEnvelopeSchema.safeParse(raw);
  if (!envelope.success) throw invalidOutput({ stage: "envelope" });

  const proposals = new Map<number, ClassificationProposal>();
  let dropped = 0;
  for (const rawItem of envelope.data.proposals) {
    const parsedItem = proposalItemSchema.safeParse(rawItem);
    if (!parsedItem.success) {
      dropped += 1;
      continue;
    }
    const item = parsedItem.data;
    if (proposals.has(item.row)) continue;
    const { category_key, unknown_category } = resolveProposedCategory(item.category_key);
    proposals.set(item.row, {
      category_key,
      nature: (item.nature ?? null) as Nature | null,
      recurring: (item.recurring ?? null) as Recurring | null,
      cost_type: (item.cost_type ?? null) as CostType | null,
      model_estimate: item.model_estimate ?? null,
      unknown_category,
    });
  }
  return { proposals, dropped };
}

export interface ClassifyUnmatchedRowsInput {
  rows: readonly ParsedRow[];
  currency: string;
  rules: readonly Rule[];
  locale: string;
  gateway: Pick<AiGateway, "complete">;
  selection: AiSelection;
}

export interface ClassificationResult {
  proposals: Map<number, ClassificationProposal>;
  ai: AiExtractionMetadata | null;
  warnings: string[];
}

/**
 * Sends the unmatched rows to the configured AI connector in bounded batches
 * and returns the validated proposals keyed by `source_row`. Never throws for
 * AI failures: it reports `ai_classification_failed` and leaves those rows
 * unclassified so the deterministic review still works.
 */
export async function classifyUnmatchedRows(
  input: ClassifyUnmatchedRowsInput,
): Promise<ClassificationResult> {
  const proposals = new Map<number, ClassificationProposal>();
  const warnings: string[] = [];
  const warn = (code: string): void => {
    if (!warnings.includes(code)) warnings.push(code);
  };
  const bounded = input.rows.slice(0, CLASSIFY_BATCH_SIZE * CLASSIFY_MAX_BATCHES);
  if (bounded.length < input.rows.length) warn("ai_classification_truncated");
  if (bounded.length === 0) return { proposals, ai: null, warnings };

  let ai: AiExtractionMetadata | null = {
    connector_id: input.selection.primary.connectorId,
    model: input.selection.primary.model,
    prompt_version: CLASSIFY_PROMPT_VERSION,
  };

  for (let offset = 0; offset < bounded.length; offset += CLASSIFY_BATCH_SIZE) {
    const batch = bounded.slice(offset, offset + CLASSIFY_BATCH_SIZE);
    const promptRows: ClassificationPromptRow[] = batch.map((row) => ({
      row: row.source_row,
      occurred_on: row.occurred_on,
      concept: row.concept,
      amount_minor: row.amount_minor,
      direction: row.amount_minor < 0 ? "debit" : "credit",
      currency: row.currency ?? input.currency,
    }));
    const prompt = buildClassificationPrompt({
      locale: input.locale,
      currency: input.currency,
      rows: promptRows,
      rules: input.rules,
    });
    try {
      const completion = await input.gateway.complete({
        moduleKey: "finances",
        operation: CLASSIFY_OPERATION,
        selection: input.selection,
        system: prompt.system,
        user: prompt.user,
        jsonSchema: CLASSIFICATION_JSON_SCHEMA,
      });
      ai = {
        connector_id: completion.connectorId,
        model: completion.model,
        prompt_version: CLASSIFY_PROMPT_VERSION,
      };
      const parsed = parseClassificationAnswer(completion.json);
      if (parsed.dropped > 0) warn("ai_classification_failed");
      const requested = new Set(batch.map((row) => row.source_row));
      for (const [row, proposal] of parsed.proposals) {
        if (requested.has(row)) proposals.set(row, proposal);
      }
    } catch {
      warn("ai_classification_failed");
      break;
    }
  }

  return { proposals, ai, warnings };
}
