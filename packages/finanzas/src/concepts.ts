import { randomUUID } from "node:crypto";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinanzasDeps } from "./members";
import { conceptPatternKey, type ConceptPattern } from "./rules";

/**
 * Concept dictionary (spec §4.2, §5.4, §7.6): patterns of normalised concepts
 * or prefixes with the `category_variable` flag. The seeded generic bank
 * patterns are variable (a Bizum, a transfer, a receipt... may be any
 * category); the flag is queryable and toggleable from the review and the
 * panel so it is a manageable dictionary, not a magic list buried in code.
 */

export const CONCEPT_SEED_REASON =
  "Generic bank pattern: the category is variable by default.";

/** Rows seeded by migration 1.3.0; the SQL seed mirrors this list. */
export const SEEDED_CONCEPT_PATTERNS: readonly {
  pattern: string;
  match: "exact" | "prefix";
}[] = [
  { pattern: "bizum", match: "prefix" },
  { pattern: "bizums", match: "prefix" },
  { pattern: "transferencia", match: "prefix" },
  { pattern: "transferencias", match: "prefix" },
  { pattern: "transfer", match: "prefix" },
  { pattern: "transfers", match: "prefix" },
  { pattern: "transf", match: "prefix" },
  { pattern: "trf", match: "prefix" },
  { pattern: "pago", match: "exact" },
  { pattern: "pagos", match: "exact" },
  { pattern: "compra", match: "exact" },
  { pattern: "compras", match: "exact" },
  { pattern: "recibo", match: "exact" },
  { pattern: "recibos", match: "exact" },
  { pattern: "domiciliacion", match: "exact" },
  { pattern: "domiciliaciones", match: "exact" },
  { pattern: "domiciliado", match: "exact" },
  { pattern: "domiciliada", match: "exact" },
  { pattern: "domiciliados", match: "exact" },
  { pattern: "domiciliadas", match: "exact" },
  { pattern: "adeudo", match: "exact" },
  { pattern: "adeudos", match: "exact" },
  { pattern: "adeudo domiciliacion", match: "exact" },
  { pattern: "cargo", match: "exact" },
  { pattern: "cargos", match: "exact" },
  { pattern: "liquidacion", match: "exact" },
  { pattern: "liquidaciones", match: "exact" },
];

export interface ConceptPatternView extends ConceptPattern {
  id: string;
  pattern: string;
  match: "exact" | "prefix";
  category_variable: boolean;
  reason: string;
  source: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SetConceptVariableInput {
  category_variable: boolean;
  reason?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireId(value: string, name: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

const CONCEPT_SELECT = `
  select id, pattern, match, category_variable, reason, source,
         updated_by, created_at, updated_at
    from module_finanzas.concept_patterns
`;

export function conceptPatternFromRow(row: Record<string, unknown>): ConceptPattern {
  return {
    id: String(row.id),
    pattern: String(row.pattern),
    match: row.match === "prefix" ? "prefix" : "exact",
    category_variable: row.category_variable === true || row.category_variable === "true",
    reason: row.reason === null || row.reason === undefined ? "" : String(row.reason),
    source: row.source === null || row.source === undefined ? "seed" : String(row.source),
    updated_by: nullableString(row.updated_by),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

function conceptPatternViewFromRow(row: Record<string, unknown>): ConceptPatternView {
  const base = conceptPatternFromRow(row);
  return {
    ...base,
    id: base.id!,
    reason: base.reason!,
    source: base.source!,
    updated_by: base.updated_by ?? null,
    created_at: base.created_at!,
    updated_at: base.updated_at!,
  };
}

/** Global concept dictionary, optionally filtered to the variable rows. */
export async function listConceptPatterns(
  deps: FinanzasDeps,
  options: { categoryVariable?: boolean | null } = {},
): Promise<ConceptPatternView[]> {
  const categoryVariable = options.categoryVariable ?? null;
  const { rows } = await deps.db.query(
    `${CONCEPT_SELECT}
      where ($1::boolean is null or category_variable = $1)
      order by pattern asc, match asc`,
    [categoryVariable],
  );
  return rows.map(conceptPatternViewFromRow);
}

/**
 * Panel/API toggle: updates the flag, reason, who changed it and when. The
 * next extraction and confirmation consult the updated row.
 */
export async function setConceptPatternVariable(
  deps: FinanzasDeps,
  actorId: string,
  rawConceptId: string,
  input: SetConceptVariableInput,
): Promise<ConceptPatternView> {
  const conceptId = requireId(rawConceptId, "concept id");
  const normalizedActor = requireId(actorId, "user id");
  if (typeof input.category_variable !== "boolean") {
    throw new DomainError("validation_failed", "category_variable must be a boolean");
  }
  const reason =
    typeof input.reason === "string" && input.reason.trim() !== ""
      ? input.reason.trim()
      : input.category_variable
        ? "Marked as a variable category in the panel"
        : "Unmarked as a variable category in the panel";
  if (reason.length > 200) {
    throw new DomainError("validation_failed", "reason is too long");
  }
  const now = deps.now?.() ?? new Date();
  const nowIso = now.toISOString();
  const { rows } = await deps.db.query(
    `update module_finanzas.concept_patterns
        set category_variable = $2,
            reason = $3,
            source = 'panel',
            updated_by = $4,
            updated_at = $5
      where id = $1
      returning id, pattern, match, category_variable, reason, source,
                updated_by, created_at, updated_at`,
    [conceptId, input.category_variable, reason, normalizedActor, nowIso],
  );
  if (!rows[0]) throw new DomainError("not_found");
  return conceptPatternViewFromRow(rows[0]);
}

/**
 * Recorded change from the review confirmation: marks the concept variable or
 * remembers it (`category_variable = false`) with actor and timestamp.
 */
export async function upsertConceptPatternFlag(
  db: QueryClient,
  input: {
    pattern: string;
    categoryVariable: boolean;
    reason: string;
    source: "review" | "panel";
    actorId: string;
    now: string;
    id?: string;
  },
): Promise<ConceptPatternView | null> {
  const pattern = input.pattern.trim();
  if (pattern.length === 0) return null;
  const { rows } = await db.query(
    `insert into module_finanzas.concept_patterns
       (id, pattern, match, category_variable, reason, source, updated_by, created_at, updated_at)
     values ($1, $2, 'exact', $3, $4, $5, $6, $7, $7)
     on conflict (pattern, match) do update
        set category_variable = excluded.category_variable,
            reason = excluded.reason,
            source = excluded.source,
            updated_by = excluded.updated_by,
            updated_at = excluded.updated_at
     returning id, pattern, match, category_variable, reason, source,
               updated_by, created_at, updated_at`,
    [
      input.id ?? randomUUID(),
      pattern,
      input.categoryVariable,
      input.reason.slice(0, 200),
      input.source,
      input.actorId,
      input.now,
    ],
  );
  return rows[0] ? conceptPatternViewFromRow(rows[0]) : null;
}

/** Convenience for callers that only have the raw concept. */
export function conceptPatternForConcept(concept: string): string {
  return conceptPatternKey(concept);
}
