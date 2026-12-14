import type { Rule } from "./rules.js";

const toIso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value ?? "");

/** Maps a `module_finanzas.rules` row to the pure rules-engine shape. */
export function ruleFromRow(row: Record<string, unknown>): Rule {
  return {
    id: String(row.id),
    account_id: row.account_id === null || row.account_id === undefined ? null : String(row.account_id),
    bank_account_id:
      row.bank_account_id === null || row.bank_account_id === undefined
        ? null
        : String(row.bank_account_id),
    origin: String(row.origin) as Rule["origin"],
    pattern: String(row.pattern),
    match: String(row.match) as Rule["match"],
    amount_minor:
      row.amount_minor === null || row.amount_minor === undefined ? null : Number(row.amount_minor),
    category_key: String(row.category_key),
    nature: String(row.nature) as Rule["nature"],
    recurring: String(row.recurring) as Rule["recurring"],
    cost_type: String(row.cost_type) as Rule["cost_type"],
    beneficiary: String(row.beneficiary) as Rule["beneficiary"],
    reimbursable: String(row.reimbursable) as Rule["reimbursable"],
    envelope_id:
      row.envelope_id === null || row.envelope_id === undefined ? null : String(row.envelope_id),
    active: row.active === true,
    precedence: Number(row.precedence),
    normalization_version: Number(row.normalization_version),
    hits: Number(row.hits),
    last_hit_at:
      row.last_hit_at === null || row.last_hit_at === undefined ? null : toIso(row.last_hit_at),
    learned_from: (row.learned_from ?? null) as Rule["learned_from"],
    created_by:
      row.created_by === null || row.created_by === undefined ? null : String(row.created_by),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}
