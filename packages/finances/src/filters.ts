import { DomainError } from "@027apps/core/errors.js";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "./rules";

/**
 * Filters shared by the confirmed-movements list and the report (spec §6.7,
 * §11.1): a date range, a set of categories, the five closed attributes and
 * an envelope. `envelopeId` has three states: absent means any envelope,
 * `null` means movements without an envelope and a uuid targets one envelope.
 *
 * The clauses are built with bound parameters only; nothing from the filter
 * is ever interpolated into the SQL text.
 */
export interface MovementFilter {
  from?: string | null;
  to?: string | null;
  /** Optional bank-account scope inside the group (`bank_account_id` in the API). */
  bankAccountId?: string | null;
  /** Case- and accent-insensitive substring search over the movement concept. */
  concept?: string | null;
  categories?: readonly string[];
  nature?: Nature | null;
  recurring?: Recurring | null;
  costType?: CostType | null;
  beneficiary?: Beneficiary | null;
  reimbursable?: Reimbursable | null;
  envelopeId?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const CONCEPT_SEARCH_MAX_LENGTH = 120;
/** SQL predicate for a bound concept search parameter (position ?). */
export const CONCEPT_SEARCH_SQL =
  "position(? in translate(lower(mv.concept), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc')) > 0";

/**
 * Normalised search term for the concept substring filter: trimmed, lower-case
 * and without diacritics, so "cafe" finds "CAFÉ". Returns null for an empty
 * filter and rejects excessively long input.
 */
export function conceptSearchTerm(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new DomainError("validation_failed", "invalid concept filter", {
      reason: "invalid_concept",
    });
  }
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > CONCEPT_SEARCH_MAX_LENGTH) {
    throw new DomainError("validation_failed", "invalid concept filter", {
      reason: "invalid_concept",
    });
  }
  return trimmed
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const NATURES: readonly Nature[] = ["one_off", "subscription", "refund", "fee", "transfer"];
const RECURRING: readonly Recurring[] = ["yes", "no"];
const COST_TYPES: readonly CostType[] = ["fixed", "variable"];
const BENEFICIARIES: readonly Beneficiary[] = ["me", "partner", "children", "household", "others"];
const REIMBURSABLES: readonly Reimbursable[] = ["yes", "no", "pending"];

function isoDate(value: string, name: string): string {
  if (!DATE.test(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`, { reason: `invalid_${name}` });
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new DomainError("validation_failed", `invalid ${name}`, { reason: `invalid_${name}` });
  }
  return value;
}

function domainValue<T extends string>(
  value: string | null | undefined,
  allowed: readonly T[],
  name: string,
): T | null {
  if (value === null || value === undefined) return null;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`, { reason: `invalid_${name}` });
  }
  return value as T;
}

function categoryList(categories: readonly string[] | undefined): string[] {
  if (!categories || categories.length === 0) return [];
  const unique: string[] = [];
  for (const category of categories) {
    if (typeof category !== "string" || category.length < 1 || category.length > 64) {
      throw new DomainError("validation_failed", "invalid category filter", {
        reason: "invalid_category",
      });
    }
    if (!unique.includes(category)) unique.push(category);
  }
  return unique;
}

/**
 * SQL clauses (each starting with ` and `) and their bound parameters for a
 * movement filter. `nextIndex` is the next free `$n` placeholder.
 */
export function movementFilterSql(
  filter: MovementFilter,
  nextIndex: number,
): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  let index = nextIndex;
  const add = (clause: string, value: unknown): void => {
    clauses.push(clause.replace("?", `$${index}`));
    params.push(value);
    index += 1;
  };
  if (filter.from) {
    add("mv.occurred_on >= ?::date", isoDate(filter.from, "from"));
  }
  if (filter.to) {
    add("mv.occurred_on <= ?::date", isoDate(filter.to, "to"));
  }
  if (filter.bankAccountId) {
    if (!UUID.test(filter.bankAccountId)) {
      throw new DomainError("validation_failed", "invalid bank account id", {
        reason: "invalid_bank_account_id",
      });
    }
    add("mv.bank_account_id = ?::uuid", filter.bankAccountId);
  }
  const concept = conceptSearchTerm(filter.concept);
  if (concept) {
    add(CONCEPT_SEARCH_SQL, concept);
  }
  const categories = categoryList(filter.categories);
  if (categories.length > 0) {
    add("mv.category_key = any(?::text[])", categories);
  }
  const nature = domainValue(filter.nature, NATURES, "nature");
  if (nature) add("mv.nature = ?", nature);
  const recurring = domainValue(filter.recurring, RECURRING, "recurring");
  if (recurring) add("mv.recurring = ?", recurring);
  const costType = domainValue(filter.costType, COST_TYPES, "cost_type");
  if (costType) add("mv.cost_type = ?", costType);
  const beneficiary = domainValue(filter.beneficiary, BENEFICIARIES, "beneficiary");
  if (beneficiary) add("mv.beneficiary = ?", beneficiary);
  const reimbursable = domainValue(filter.reimbursable, REIMBURSABLES, "reimbursable");
  if (reimbursable) add("mv.reimbursable = ?", reimbursable);
  if (filter.envelopeId !== undefined) {
    if (filter.envelopeId === null) {
      clauses.push("mv.envelope_id is null");
    } else {
      if (!UUID.test(filter.envelopeId)) {
        throw new DomainError("validation_failed", "invalid envelope", {
          reason: "invalid_envelope",
        });
      }
      add("mv.envelope_id = ?::uuid", filter.envelopeId);
    }
  }
  return {
    sql: clauses.map((clause) => ` and ${clause}`).join(""),
    params,
  };
}
