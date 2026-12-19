import { z } from "zod";
import { computeChecksum } from "./checksum";
import type { ParsedRow, ParsedStatement, StatementMetadata } from "./types";

/**
 * Deterministic structural baseline of a tabular statement.
 *
 * AI interpretation of CSV/XLSX is useful for proposals (category, nature,
 * confidence) but can misread an amount, duplicate or drop a row, or invent a
 * balance. When the deterministic parser reads the same file and its checksum
 * is fully `ok`, those rows are the authoritative structure. The baseline is
 * produced in the plan phase, bound by hash in the plan token, echoed by the
 * client to the complete phase and merged with the AI proposals by row match.
 */
export interface ExtractionBaseline {
  rows: ParsedRow[];
  metadata: StatementMetadata;
}

const baselineRowSchema = z
  .object({
    source_row: z.number().int().min(1),
    occurred_on: z.string().min(1),
    concept: z.string(),
    amount_minor: z.number().int(),
    balance_after_minor: z.number().int().nullable(),
    currency: z.string().nullable(),
  })
  .strict();

const baselineMetadataSchema = z
  .object({
    opening_balance_minor: z.number().int().nullable(),
    closing_balance_minor: z.number().int().nullable(),
    total_in_minor: z.number().int().nullable(),
    total_out_minor: z.number().int().nullable(),
    period_start: z.string().nullable(),
    period_end: z.string().nullable(),
  })
  .strict();

export const extractionBaselineSchema = z
  .object({
    rows: z.array(baselineRowSchema).min(1),
    metadata: baselineMetadataSchema,
  })
  .strict();

/** Builds the baseline only when the deterministic parser checksum is ok. */
export function buildExtractionBaseline(parsed: ParsedStatement): ExtractionBaseline | null {
  if (computeChecksum(parsed.rows, parsed.metadata).status !== "ok") return null;
  return {
    rows: parsed.rows.map((row) => ({
      source_row: row.source_row,
      occurred_on: row.occurred_on,
      concept: row.concept,
      amount_minor: row.amount_minor,
      balance_after_minor: row.balance_after_minor,
      currency: row.currency,
    })),
    metadata: { ...parsed.metadata },
  };
}

/** True when a received baseline is structurally usable and its checksum is ok. */
export function isUsableBaseline(baseline: ExtractionBaseline): boolean {
  return (
    baseline.rows.length > 0 &&
    computeChecksum(baseline.rows, baseline.metadata).status === "ok"
  );
}

export interface BaselineMergeStats {
  rows: ParsedRow[];
  matched: number;
}

function normalizeConcept(concept: string): string {
  return concept.trim().replace(/\s+/g, " ").toUpperCase();
}

function key(...parts: Array<string | number | null>): string {
  return parts.map((part) => (part === null ? "" : String(part))).join("\u0001");
}

/**
 * Merges AI proposals onto deterministic baseline rows.
 *
 * Matching prefers the exact printed row (date, amount, balance) and falls
 * back to date + concept and then date alone, so a model that misread an
 * amount still donates its category proposal to the right movement. Extra AI
 * rows are discarded; baseline rows with no match keep rules only.
 */
export function mergeAiProposals(
  baseline: ExtractionBaseline,
  aiRows: ParsedRow[],
): BaselineMergeStats {
  const used = new Array<boolean>(aiRows.length).fill(false);
  const exact = new Map<string, number[]>();
  const dateConcept = new Map<string, number[]>();
  const dateOnly = new Map<string, number[]>();
  const push = (map: Map<string, number[]>, mapKey: string, index: number) => {
    const list = map.get(mapKey);
    if (list) list.push(index);
    else map.set(mapKey, [index]);
  };
  aiRows.forEach((row, index) => {
    push(exact, key(row.occurred_on, row.amount_minor, row.balance_after_minor), index);
    push(dateConcept, key(row.occurred_on, normalizeConcept(row.concept)), index);
    push(dateOnly, row.occurred_on, index);
  });

  const take = (
    candidates: number[] | undefined,
    predicate?: (row: ParsedRow) => boolean,
  ): number | null => {
    if (!candidates) return null;
    for (const index of candidates) {
      if (used[index]) continue;
      if (predicate && !predicate(aiRows[index]!)) continue;
      used[index] = true;
      return index;
    }
    return null;
  };

  let matched = 0;
  const rows: ParsedRow[] = baseline.rows.map((base) => {
    const normalized = normalizeConcept(base.concept);
    const aiIndex =
      take(exact.get(key(base.occurred_on, base.amount_minor, base.balance_after_minor)), (row) =>
        normalizeConcept(row.concept) === normalized,
      ) ??
      take(exact.get(key(base.occurred_on, base.amount_minor, base.balance_after_minor))) ??
      take(dateConcept.get(key(base.occurred_on, normalized))) ??
      take(dateOnly.get(base.occurred_on));
    if (aiIndex === null) return { ...base };
    const ai = aiRows[aiIndex]!;
    matched += 1;
    return {
      ...base,
      ...(ai.proposal ? { proposal: { ...ai.proposal } } : {}),
      model_estimate: ai.model_estimate ?? null,
      unknown_category: ai.unknown_category === true,
    };
  });
  return { rows, matched };
}

/**
 * Whether the AI rows themselves show transcription damage (independent of a
 * statement whose declared totals genuinely disagree with its rows).
 */
function aiRowsLookTranscribedWrong(parsed: ParsedStatement, checksum: ReturnType<typeof computeChecksum>): boolean {
  if (checksum.continuity.mismatches > 0) return true;
  if (checksum.status === "unverifiable") return true;
  const declared = parsed.metadata;
  const hasDeclaredValues =
    declared.opening_balance_minor !== null ||
    declared.closing_balance_minor !== null ||
    declared.total_in_minor !== null ||
    declared.total_out_minor !== null;
  // With no declared values every check comes from the rows' own balances, so
  // a failed balance check means the transcription contradicts itself.
  return checksum.status === "mismatch" && !hasDeclaredValues;
}

/**
 * Replaces a damaged AI statement's structure with a verified deterministic
 * baseline while preserving AI proposals and provenance. A statement that is
 * internally consistent but disagrees with its own declared totals keeps the
 * AI result so the genuine mismatch reaches the review acknowledgement.
 */
export function preferDeterministicBaseline(
  aiParsed: ParsedStatement,
  baseline: ExtractionBaseline | null,
): ParsedStatement {
  if (!baseline || !isUsableBaseline(baseline)) return aiParsed;
  const checksum = computeChecksum(aiParsed.rows, aiParsed.metadata);
  if (!aiRowsLookTranscribedWrong(aiParsed, checksum)) return aiParsed;
  const merged = mergeAiProposals(baseline, aiParsed.rows);
  return {
    ...aiParsed,
    rows: merged.rows,
    metadata: { ...baseline.metadata },
    row_errors: [],
    dropped_rows: 0,
  };
}
