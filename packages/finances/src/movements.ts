import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@027apps/core/errors.js";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { CONCEPT_SEARCH_SQL, conceptSearchTerm } from "./filters.js";
import type { FinancesDeps, MemberRole } from "./members.js";
import { persistRuleLearnings } from "./confirm";
import { normalizeClassificationCoherence } from "./coherence";
import { ruleFromRow } from "./rule-row";
import { resolveBankAccountFilter } from "./bank-filter";
import {
  learnRuleFromConfirmation,
  type Beneficiary,
  type ConfirmedMovement,
  type CostType,
  type Nature,
  type Recurring,
  type Reimbursable,
  type Rule,
} from "./rules";

/**
 * Confirmed movement reads and post-confirmation corrections (spec §7.5,
 * §11.1). A correction only touches classification (category, the five closed
 * attributes and the envelope): the amount, date and concept belong to the
 * statement and never change. Every real change leaves a `movement_decisions`
 * row with `action = 'override'` and the before/after classification, and
 * never rewrites a rule or an earlier movement.
 */

const natureSchema = z.enum(["one_off", "subscription", "refund", "fee", "transfer"]);
const recurringSchema = z.enum(["yes", "no"]);
const costTypeSchema = z.enum(["fixed", "variable"]);
const beneficiarySchema = z.enum(["me", "partner", "children", "household", "others"]);
const reimbursableSchema = z.enum(["yes", "no", "pending"]);

const correctionFields = {
  category_key: z.string().min(1).max(64).optional(),
  nature: natureSchema.optional(),
  recurring: recurringSchema.optional(),
  cost_type: costTypeSchema.optional(),
  beneficiary: beneficiarySchema.optional(),
  reimbursable: reimbursableSchema.optional(),
  envelope_id: z.uuid().nullable().optional(),
};

/** PATCH /movements/{id}: classification fields only, and at least one. */
export const movementCorrectionSchema = z
  .object(correctionFields)
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one classification field is required",
  });

export type MovementCorrectionInput = z.input<typeof movementCorrectionSchema>;
type CheckedCorrection = z.output<typeof movementCorrectionSchema>;

export interface MovementView {
  id: string;
  import_id: string | null;
  account_id: string;
  bank_account_id: string;
  occurred_on: string;
  amount_minor: number;
  currency: string;
  concept: string;
  normalized_concept: string;
  category_key: string;
  nature: Nature;
  recurring: Recurring;
  cost_type: CostType;
  beneficiary: Beneficiary;
  reimbursable: Reimbursable;
  envelope_id: string | null;
  matched_rule_id: string | null;
  occurrence: number;
  created_at: string;
  updated_at: string;
}

export interface MovementCorrectionDeps extends FinancesDeps {
  /** Defaults to the Core adapter over `public.api_idempotency`. */
  idempotencyStore?: IdempotencyStore;
}

export interface MovementQuery {
  accountId?: string | null;
  bankAccountId?: string | null;
  importId?: string | null;
  concept?: string | null;
  from?: string | null;
  to?: string | null;
  categories?: readonly string[] | null;
  nature?: Nature | null;
  recurring?: Recurring | null;
  costType?: CostType | null;
  beneficiary?: Beneficiary | null;
  reimbursable?: Reimbursable | null;
  envelopeId?: string | null;
  noEnvelope?: boolean;
  limit?: number;
  offset?: number;
}

export interface MovementCurrencyTotal {
  currency: string;
  amount_minor: number;
}

export interface MovementListResult {
  movements: MovementView[];
  total: number;
  totals: MovementCurrencyTotal[];
}

export interface ImportBankAccountOption {
  id: string;
  name: string;
  institution: string | null;
  kind: string;
  currency: string;
  iban_last4: string | null;
}

export interface ImportAccountOption {
  id: string;
  name: string;
  base_currency: string;
  role: MemberRole;
  bank_accounts: ImportBankAccountOption[];
}

export interface EnvelopeOption {
  id: string;
  account_id: string;
  name: string;
  color_slot: string;
}

export interface ImportOptions {
  accounts: ImportAccountOption[];
  envelopes: EnvelopeOption[];
}

interface Classification {
  category_key: string;
  nature: Nature;
  recurring: Recurring;
  cost_type: CostType;
  beneficiary: Beneficiary;
  reimbursable: Reimbursable;
  envelope_id: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function requireId(value: string, name: string, code: "validation_failed" | "not_found" = "validation_failed"): string {
  if (!UUID.test(value)) throw new DomainError(code, `invalid ${name}`);
  return value;
}

function optionalId(value: string | null | undefined, name: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  return requireId(value, name);
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value ?? "");
}

function toDateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value ?? "");
  return DATE.test(text) ? text : text.slice(0, 10);
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function toMovementView(row: Record<string, unknown>): MovementView {
  return {
    id: String(row.id),
    import_id: nullableString(row.import_id),
    account_id: String(row.account_id),
    bank_account_id: String(row.bank_account_id),
    occurred_on: toDateOnly(row.occurred_on),
    amount_minor: Number(row.amount_minor),
    currency: String(row.currency).trim(),
    concept: String(row.concept),
    normalized_concept: String(row.normalized_concept ?? ""),
    category_key: String(row.category_key),
    nature: String(row.nature) as Nature,
    recurring: String(row.recurring) as Recurring,
    cost_type: String(row.cost_type) as CostType,
    beneficiary: String(row.beneficiary) as Beneficiary,
    reimbursable: String(row.reimbursable) as Reimbursable,
    envelope_id: nullableString(row.envelope_id),
    matched_rule_id: nullableString(row.matched_rule_id),
    occurrence: Number(row.occurrence ?? 1),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

function classificationOf(row: Record<string, unknown>): Classification {
  return {
    category_key: String(row.category_key),
    nature: String(row.nature) as Nature,
    recurring: String(row.recurring) as Recurring,
    cost_type: String(row.cost_type) as CostType,
    beneficiary: String(row.beneficiary) as Beneficiary,
    reimbursable: String(row.reimbursable) as Reimbursable,
    envelope_id: nullableString(row.envelope_id),
  };
}

function mergeClassification(current: Classification, patch: CheckedCorrection): Classification {
  const next: Classification = { ...current };
  if (patch.category_key !== undefined) next.category_key = patch.category_key;
  if (patch.nature !== undefined) next.nature = patch.nature;
  if (patch.recurring !== undefined) next.recurring = patch.recurring;
  if (patch.cost_type !== undefined) next.cost_type = patch.cost_type;
  if (patch.beneficiary !== undefined) next.beneficiary = patch.beneficiary;
  if (patch.reimbursable !== undefined) next.reimbursable = patch.reimbursable;
  if (patch.envelope_id !== undefined) next.envelope_id = patch.envelope_id;
  // A subscription is always recurring and fixed cost (spec §5.2), including
  // legacy rows corrected into or out of a subscription.
  return normalizeClassificationCoherence(next);
}

function sameClassification(left: Classification, right: Classification): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function validationError(message: string, details: Record<string, unknown>): DomainError {
  return new DomainError("validation_failed", message, details);
}

async function validateClassification(
  db: QueryClient,
  accountId: string,
  next: Classification,
  categoryChanged: boolean,
): Promise<void> {
  if (categoryChanged) {
    const { rows } = await db.query(
      "select key from module_finances.categories where key = $1 limit 1",
      [next.category_key],
    );
    if (!rows[0]) {
      throw validationError("The category is not in the closed catalogue", {
        reason: "invalid_category",
        category_key: next.category_key,
      });
    }
  }
  if (next.category_key === "internal.transfer" && next.nature !== "transfer") {
    throw validationError("An internal transfer must have the transfer nature", {
      reason: "invalid_nature_for_category",
    });
  }
  if (
    (next.reimbursable === "yes" || next.reimbursable === "pending") &&
    !next.category_key.startsWith("trabajo.")
  ) {
    throw validationError("Reimbursable or pending only applies to work categories", {
      reason: "reimbursable_requires_work_category",
    });
  }
  if (next.envelope_id !== null) {
    const { rows } = await db.query(
      "select id from module_finances.envelopes where account_id = $1 and id = $2 limit 1",
      [accountId, next.envelope_id],
    );
    if (!rows[0]) {
      throw validationError("The envelope does not belong to this account", {
        reason: "invalid_envelope",
      });
    }
  }
}

async function run<T>(deps: FinancesDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

async function saveCorrection(
  deps: MovementCorrectionDeps,
  actorId: string,
  movementId: string,
  patch: CheckedCorrection,
): Promise<MovementView> {
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `select mv.id, mv.import_id, mv.account_id, mv.bank_account_id, mv.occurred_on,
              mv.amount_minor, mv.currency, mv.concept, mv.normalized_concept,
              mv.dedupe_concept, mv.normalization_version, mv.category_key, mv.nature,
              mv.recurring, mv.cost_type, mv.beneficiary, mv.reimbursable, mv.envelope_id,
              mv.matched_rule_id, mv.dedupe_key, mv.occurrence, mv.created_by,
              mv.created_at, mv.updated_at, m.role
         from module_finances.movements mv
         join module_finances.members m
           on m.account_id = mv.account_id
          and m.user_id = $2
          and m.state = 'active'
        where mv.id = $1
        for update of mv`,
      [movementId, actorId],
    );
    const row = rows[0];
    if (!row) throw new DomainError("not_found");
    if (String(row.role) === "viewer") throw new DomainError("forbidden");

    const before = classificationOf(row);
    const after = mergeClassification(before, patch);
    await validateClassification(db, String(row.account_id), after, patch.category_key !== undefined);
    if (sameClassification(before, after)) return toMovementView(row);

    const nowIso = deps.now ? deps.now().toISOString() : new Date().toISOString();
    const { rows: updated } = await db.query(
      `update module_finances.movements
          set category_key = $2, nature = $3, recurring = $4, cost_type = $5,
              beneficiary = $6, reimbursable = $7, envelope_id = $8,
              updated_at = $9
        where id = $1 and account_id = $10
        returning updated_at`,
      [
        movementId,
        after.category_key,
        after.nature,
        after.recurring,
        after.cost_type,
        after.beneficiary,
        after.reimbursable,
        after.envelope_id,
        nowIso,
        String(row.account_id),
      ],
    );
    const updatedAt = updated[0]?.updated_at ?? nowIso;
    await db.query(
      `insert into module_finances.movement_decisions
         (movement_id, account_id, actor_id, action, overrode_rule_id, before, after, created_at)
       values ($1, $2, $3, 'override', $4, $5::jsonb, $6::jsonb, $7)`,
      [
        movementId,
        String(row.account_id),
        actorId,
        nullableString(row.matched_rule_id),
        JSON.stringify(before),
        JSON.stringify(after),
        toIso(updatedAt),
      ],
    );
    return toMovementView({
      ...row,
      ...after,
      updated_at: updatedAt,
    });
  });
}

/**
 * Corrects the classification of an already confirmed movement. Access is
 * checked through active membership (a `viewer` never writes), and the same
 * Idempotency-Key replays the stored answer without a second decision.
 */
export async function correctMovement(
  deps: MovementCorrectionDeps,
  actorId: string,
  rawMovementId: string,
  input: unknown,
  options: { idempotencyKey?: string | null } = {},
): Promise<MovementView> {
  const normalizedActor = requireId(actorId, "user id");
  const movementId = requireId(rawMovementId, "movement id");
  const parsed = movementCorrectionSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid movement correction", parsed.error.flatten());
  }
  const patch = parsed.data;
  const idempotencyKey = parseIdempotencyKey(options.idempotencyKey);
  if (!idempotencyKey) {
    return saveCorrection(deps, normalizedActor, movementId, patch);
  }
  const store = deps.idempotencyStore ?? createPostgresIdempotencyStore(deps.db);
  return withIdempotency(
    store,
    {
      callerKind: "delegated",
      callerId: normalizedActor,
      endpoint: `finances/movements/${movementId}`,
      key: idempotencyKey,
    },
    { movement_id: movementId, ...patch },
    () => saveCorrection(deps, normalizedActor, movementId, patch),
  );
}

const NATURE_VALUES = new Set(["one_off", "subscription", "refund", "fee", "transfer"]);
const RECURRING_VALUES = new Set(["yes", "no"]);
const COST_TYPE_VALUES = new Set(["fixed", "variable"]);
const BENEFICIARY_VALUES = new Set(["me", "partner", "children", "household", "others"]);
const REIMBURSABLE_VALUES = new Set(["yes", "no", "pending"]);
const CATEGORY_KEY = /^[a-z_]+\.[a-z_]+$/;

function optionalDate(value: string | null | undefined, name: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (!DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new DomainError("validation_failed", `invalid ${name}`);
  }
  return value;
}

function optionalEnum<T extends string>(
  value: string | null | undefined,
  allowed: ReadonlySet<string>,
  name: string,
): T | null {
  if (value === null || value === undefined || value === "") return null;
  if (!allowed.has(value)) throw new DomainError("validation_failed", `invalid ${name}`);
  return value as T;
}

function optionalCategories(value: readonly string[] | null | undefined): string[] | null {
  if (value === null || value === undefined || value.length === 0) return null;
  const unique: string[] = [];
  for (const raw of value) {
    const key = typeof raw === "string" ? raw.trim() : "";
    if (!CATEGORY_KEY.test(key)) throw new DomainError("validation_failed", "invalid category key");
    if (!unique.includes(key)) unique.push(key);
  }
  if (unique.length > 60) throw new DomainError("validation_failed", "too many category filters");
  return unique;
}

function boundedLimit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 25;
  return Math.min(100, Math.max(1, Math.floor(value)));
}

function boundedOffset(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export interface MovementFilterConditions {
  conditions: string[];
  params: unknown[];
}

/**
 * Validated SQL predicates shared by the confirmed-movements list and bulk
 * reclassification, so both select exactly the same movements for the same
 * filters. `startIndex` is the first free `$n` placeholder.
 */
export function movementFilterConditions(
  query: Pick<
    MovementQuery,
    | "accountId"
    | "bankAccountId"
    | "importId"
    | "concept"
    | "from"
    | "to"
    | "categories"
    | "nature"
    | "recurring"
    | "costType"
    | "beneficiary"
    | "reimbursable"
    | "envelopeId"
    | "noEnvelope"
  >,
  startIndex: number,
): MovementFilterConditions {
  const accountId = optionalId(query.accountId, "account id");
  const bankAccountId = optionalId(query.bankAccountId, "bank account id");
  const importId = optionalId(query.importId, "import id");
  const hasEnvelopeField =
    Object.prototype.hasOwnProperty.call(query, "envelopeId") && query.envelopeId !== undefined;
  const envelopeId =
    hasEnvelopeField && query.envelopeId !== null
      ? optionalId(query.envelopeId, "envelope id")
      : null;
  // `envelopeId: null` means "movements without an envelope", matching the
  // shared movement filter the report uses (spec §6.7).
  const noEnvelope =
    query.noEnvelope === true || (hasEnvelopeField && query.envelopeId === null);
  if (envelopeId && noEnvelope) {
    throw new DomainError("validation_failed", "Choose either an envelope or no envelope");
  }
  const concept = conceptSearchTerm(query.concept);
  const from = optionalDate(query.from, "from date");
  const to = optionalDate(query.to, "to date");
  if (from && to && from > to) {
    throw new DomainError("validation_failed", "from must be on or before to");
  }
  const categories = optionalCategories(query.categories);
  const nature = optionalEnum<Nature>(query.nature, NATURE_VALUES, "nature");
  const recurring = optionalEnum<Recurring>(query.recurring, RECURRING_VALUES, "recurring");
  const costType = optionalEnum<CostType>(query.costType, COST_TYPE_VALUES, "cost_type");
  const beneficiary = optionalEnum<Beneficiary>(
    query.beneficiary,
    BENEFICIARY_VALUES,
    "beneficiary",
  );
  const reimbursable = optionalEnum<Reimbursable>(
    query.reimbursable,
    REIMBURSABLE_VALUES,
    "reimbursable",
  );

  const conditions: string[] = [];
  const params: unknown[] = [];
  let index = startIndex;
  const bind = (sql: string, value: unknown): string => {
    params.push(value);
    const bound = sql.replace("$?", `$${index}`);
    index += 1;
    return bound;
  };
  if (accountId) conditions.push(bind("mv.account_id = $?::uuid", accountId));
  if (bankAccountId) conditions.push(bind("mv.bank_account_id = $?::uuid", bankAccountId));
  if (importId) conditions.push(bind("mv.import_id = $?::uuid", importId));
  if (from) conditions.push(bind("mv.occurred_on >= $?::date", from));
  if (to) conditions.push(bind("mv.occurred_on <= $?::date", to));
  if (concept) {
    params.push(concept);
    conditions.push(CONCEPT_SEARCH_SQL.replace("?", `$${index}`));
    index += 1;
  }
  if (categories) conditions.push(bind("mv.category_key = any($?::text[])", categories));
  if (nature) conditions.push(bind("mv.nature = $?", nature));
  if (recurring) conditions.push(bind("mv.recurring = $?", recurring));
  if (costType) conditions.push(bind("mv.cost_type = $?", costType));
  if (beneficiary) conditions.push(bind("mv.beneficiary = $?", beneficiary));
  if (reimbursable) conditions.push(bind("mv.reimbursable = $?", reimbursable));
  if (envelopeId) conditions.push(bind("mv.envelope_id = $?::uuid", envelopeId));
  if (noEnvelope) conditions.push("mv.envelope_id is null");
  return { conditions, params };
}

/** Confirmed movements visible to the caller, newest first, paginated. */
export async function listMovements(
  deps: FinancesDeps,
  userId: string,
  query: MovementQuery = {},
): Promise<MovementListResult> {
  const normalizedUser = requireId(userId, "user id");
  const limit = boundedLimit(query.limit);
  const offset = boundedOffset(query.offset);
  if (query.bankAccountId) {
    await resolveBankAccountFilter(
      deps.db,
      normalizedUser,
      query.bankAccountId,
      query.accountId ?? null,
    );
  }
  const built = movementFilterConditions(query, 2);
  const params: unknown[] = [normalizedUser, ...built.params];
  const where = built.conditions.length > 0 ? `where ${built.conditions.join(" and ")}` : "";
  const filterSql = `join module_finances.members m
       on m.account_id = mv.account_id
      and m.user_id = $1
      and m.state = 'active'
${where}`;

  const { rows: countRows } = await deps.db.query(
    `select count(*)::int as total
       from module_finances.movements mv
       ${filterSql}`,
    params,
  );
  const rowParams = [...params, limit, offset];
  const limitPlaceholder = `$${params.length + 1}`;
  const offsetPlaceholder = `$${params.length + 2}`;
  const { rows } = await deps.db.query(
    `select mv.id, mv.import_id, mv.account_id, mv.bank_account_id, mv.occurred_on,
            mv.amount_minor, mv.currency, mv.concept, mv.normalized_concept,
            mv.dedupe_concept, mv.normalization_version, mv.category_key, mv.nature,
            mv.recurring, mv.cost_type, mv.beneficiary, mv.reimbursable, mv.envelope_id,
            mv.matched_rule_id, mv.dedupe_key, mv.occurrence, mv.created_by,
            mv.created_at, mv.updated_at
       from module_finances.movements mv
       ${filterSql}
      order by mv.occurred_on desc, mv.created_at desc, mv.id desc
      limit ${limitPlaceholder} offset ${offsetPlaceholder}`,
    rowParams,
  );
  const { rows: totalRows } = await deps.db.query(
    `select mv.currency, coalesce(sum(mv.amount_minor), 0)::bigint as amount_minor
       from module_finances.movements mv
       ${filterSql}
      group by mv.currency
      order by mv.currency asc`,
    params,
  );
  return {
    total: Number(countRows[0]?.total ?? 0),
    movements: rows.map(toMovementView),
    totals: totalRows.map((row) => ({
      currency: String(row.currency).trim(),
      amount_minor: Number(row.amount_minor ?? 0),
    })),
  };
}

const bulkFilterSchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    concept: z.string().max(120).optional(),
    bank_account_id: z.uuid().optional(),
    categories: z.array(z.string().min(1).max(64)).max(69).optional(),
    nature: natureSchema.optional(),
    recurring: recurringSchema.optional(),
    cost_type: costTypeSchema.optional(),
    beneficiary: beneficiarySchema.optional(),
    reimbursable: reimbursableSchema.optional(),
    envelope_id: z.uuid().nullable().optional(),
    no_envelope: z.boolean().optional(),
  })
  .strict();

/**
 * POST /movements/bulk: apply one classification patch to every movement of a
 * group that matches the same filters as the movements list. `dry_run` previews
 * the matched count, a bounded sample and whether the single-concept rule can
 * be updated; the real call writes everything in one transaction.
 */
export const movementBulkSchema = z
  .object({
    account_id: z.uuid(),
    filters: bulkFilterSchema,
    changes: movementCorrectionSchema,
    learn_rule: z.boolean().optional(),
    dry_run: z.boolean().optional(),
  })
  .strict();

export type MovementBulkInput = z.input<typeof movementBulkSchema>;

/** Hard cap on one bulk reclassification; above it the preview/apply fails closed. */
export const MOVEMENT_BULK_MAX_ROWS = 5000;
/** Maximum rows returned in the preview sample. */
export const MOVEMENT_BULK_SAMPLE_SIZE = 20;

export interface MovementBulkSample {
  id: string;
  occurred_on: string;
  concept: string;
  amount_minor: number;
  currency: string;
  category_key: string;
  normalized_concept: string;
}

export interface MovementBulkResult {
  dry_run: boolean;
  matched_count: number;
  updated_count: number;
  rule_updated: boolean;
  distinct_concepts: number;
  learn_rule_possible: boolean;
  truncated: boolean;
  sample: MovementBulkSample[];
}

function toBulkSample(row: Record<string, unknown>): MovementBulkSample {
  return {
    id: String(row.id),
    occurred_on: toDateOnly(row.occurred_on),
    concept: String(row.concept),
    amount_minor: Number(row.amount_minor),
    currency: String(row.currency).trim(),
    category_key: String(row.category_key),
    normalized_concept: String(row.normalized_concept ?? ""),
  };
}

function bulkFilterQuery(
  accountId: string,
  filter: z.output<typeof bulkFilterSchema>,
): MovementQuery {
  if (filter.envelope_id && filter.no_envelope === true) {
    throw validationError("Choose either an envelope or no envelope", {
      reason: "invalid_envelope",
    });
  }
  const envelopeId =
    filter.envelope_id === undefined
      ? filter.no_envelope === true
        ? null
        : undefined
      : filter.envelope_id;
  return {
    accountId,
    bankAccountId: filter.bank_account_id ?? null,
    concept: filter.concept ?? null,
    from: filter.from ?? null,
    to: filter.to ?? null,
    categories: filter.categories ?? null,
    nature: filter.nature ?? null,
    recurring: filter.recurring ?? null,
    costType: filter.cost_type ?? null,
    beneficiary: filter.beneficiary ?? null,
    reimbursable: filter.reimbursable ?? null,
    envelopeId,
  };
}

async function validateBulkChanges(
  db: QueryClient,
  accountId: string,
  patch: CheckedCorrection,
  merged: readonly Classification[],
): Promise<void> {
  if (patch.category_key !== undefined) {
    const { rows } = await db.query(
      "select key from module_finances.categories where key = $1 limit 1",
      [patch.category_key],
    );
    if (!rows[0]) {
      throw validationError("The category is not in the closed catalogue", {
        reason: "invalid_category",
        category_key: patch.category_key,
      });
    }
  }
  if (patch.envelope_id !== undefined && patch.envelope_id !== null) {
    const { rows } = await db.query(
      "select id from module_finances.envelopes where account_id = $1 and id = $2 limit 1",
      [accountId, patch.envelope_id],
    );
    if (!rows[0]) {
      throw validationError("The envelope does not belong to this account", {
        reason: "invalid_envelope",
      });
    }
  }
  for (const next of merged) {
    if (next.category_key === "internal.transfer" && next.nature !== "transfer") {
      throw validationError("An internal transfer must have the transfer nature", {
        reason: "invalid_nature_for_category",
      });
    }
    if (
      (next.reimbursable === "yes" || next.reimbursable === "pending") &&
      !next.category_key.startsWith("trabajo.")
    ) {
      throw validationError("Reimbursable or pending only applies to work categories", {
        reason: "reimbursable_requires_work_category",
      });
    }
  }
}

async function loadExactAccountRule(
  db: QueryClient,
  accountId: string,
  pattern: string,
): Promise<Rule | null> {
  const { rows } = await db.query(
    `select id, account_id, bank_account_id, origin, pattern, match, amount_minor,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            envelope_id, active, precedence, normalization_version, hits, last_hit_at,
            learned_from, created_by, created_at, updated_at
       from module_finances.rules
      where account_id = $1
        and bank_account_id is null
        and pattern = $2
        and match = 'exact'
        and amount_minor is null
      limit 1`,
    [accountId, pattern],
  );
  return rows[0] ? ruleFromRow(rows[0]) : null;
}

/**
 * Bulk reclassification of confirmed movements matched by the same filters as
 * the movements list (spec §7.5). `dry_run` computes the preview with no
 * writes. The real call validates every merged row first, updates the matched
 * movements and inserts one `override` decision per changed row, and optionally
 * upserts the active exact account-scope rule for the single shared concept —
 * all in one transaction. Reapplying the same changes updates nothing (no new
 * decision) but still reports the matched count.
 */
export async function bulkUpdateMovements(
  deps: FinancesDeps,
  userId: string,
  input: unknown,
): Promise<MovementBulkResult> {
  const normalizedUser = requireId(userId, "user id");
  const parsed = movementBulkSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid bulk movement update", parsed.error.flatten());
  }
  const data = parsed.data;
  const accountId = requireId(data.account_id, "account id");
  const query = bulkFilterQuery(accountId, data.filters);
  const patch = data.changes;
  const dryRun = data.dry_run === true;
  const wantsRule = data.learn_rule === true;

  return run(deps, async (db) => {
    const { rows: memberRows } = await db.query(
      `select role
         from module_finances.members
        where account_id = $1 and user_id = $2 and state = 'active'`,
      [accountId, normalizedUser],
    );
    if (!memberRows[0]) throw new DomainError("not_found");
    if (String(memberRows[0].role) === "viewer") throw new DomainError("forbidden");
    if (query.bankAccountId) {
      await resolveBankAccountFilter(db, normalizedUser, query.bankAccountId, accountId);
    }

    const built = movementFilterConditions(query, 1);
    const where = built.conditions.length > 0 ? `where ${built.conditions.join(" and ")}` : "";
    const { rows: countRows } = await db.query(
      `select count(*)::int as total
         from module_finances.movements mv
         ${where}`,
      built.params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    if (total > MOVEMENT_BULK_MAX_ROWS) {
      throw validationError("Too many movements match these filters", {
        reason: "too_many_movements",
        count: total,
        max: MOVEMENT_BULK_MAX_ROWS,
      });
    }

    const { rows } = await db.query(
      `select mv.id, mv.import_id, mv.account_id, mv.bank_account_id, mv.occurred_on,
              mv.amount_minor, mv.currency, mv.concept, mv.normalized_concept,
              mv.category_key, mv.nature, mv.recurring, mv.cost_type, mv.beneficiary,
              mv.reimbursable, mv.envelope_id, mv.matched_rule_id, mv.occurrence,
              mv.created_at, mv.updated_at
         from module_finances.movements mv
         ${where}
        order by mv.occurred_on desc, mv.created_at desc, mv.id desc
        limit $${built.params.length + 1}`,
      [...built.params, MOVEMENT_BULK_MAX_ROWS],
    );

    const distinct = [...new Set(rows.map((row) => String(row.normalized_concept ?? "")))];
    const merged = rows.map((row) => mergeClassification(classificationOf(row), patch));
    const learnRulePossible = total > 0 && distinct.length === 1;
    const sample = rows.slice(0, MOVEMENT_BULK_SAMPLE_SIZE).map(toBulkSample);

    await validateBulkChanges(db, accountId, patch, merged);
    if (wantsRule && distinct.length > 1) {
      throw validationError("The affected movements have several concepts", {
        reason: "multiple_concepts",
        count: distinct.length,
      });
    }

    if (dryRun) {
      return {
        dry_run: true,
        matched_count: total,
        updated_count: 0,
        rule_updated: false,
        distinct_concepts: distinct.length,
        learn_rule_possible: learnRulePossible,
        truncated: total > sample.length,
        sample,
      };
    }

    const nowIso = deps.now ? deps.now().toISOString() : new Date().toISOString();
    const changed: Array<{
      row: Record<string, unknown>;
      before: Classification;
      after: Classification;
    }> = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index]!;
      const before = classificationOf(row);
      const after = merged[index]!;
      if (!sameClassification(before, after)) changed.push({ row, before, after });
    }

    if (changed.length > 1) {
      // One batched update + one batched audit insert keep large sets fast
      // inside the transaction (no per-row round trip).
      await db.query(
        `update module_finances.movements mv
            set category_key = data.category_key,
                nature = data.nature::module_finances.nature_domain,
                recurring = data.recurring::module_finances.recurring_domain,
                cost_type = data.cost_type::module_finances.cost_type_domain,
                beneficiary = data.beneficiary::module_finances.beneficiary_domain,
                reimbursable = data.reimbursable::module_finances.reimbursable_domain,
                envelope_id = data.envelope_id,
                updated_at = $1
           from unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::text[],
                       $7::text[], $8::text[], $9::uuid[])
                as data(id, category_key, nature, recurring, cost_type, beneficiary,
                        reimbursable, envelope_id)
          where mv.id = data.id and mv.account_id = $10`,
        [
          nowIso,
          changed.map((entry) => String(entry.row.id)),
          changed.map((entry) => entry.after.category_key),
          changed.map((entry) => entry.after.nature),
          changed.map((entry) => entry.after.recurring),
          changed.map((entry) => entry.after.cost_type),
          changed.map((entry) => entry.after.beneficiary),
          changed.map((entry) => entry.after.reimbursable),
          changed.map((entry) => entry.after.envelope_id),
          accountId,
        ],
      );
      await db.query(
        `insert into module_finances.movement_decisions
           (movement_id, account_id, actor_id, action, overrode_rule_id, before, after, created_at)
         select data.movement_id, $1::uuid, $2::uuid, 'override', data.overrode_rule_id,
                data.before::jsonb, data.after::jsonb, $3::timestamptz
           from unnest($4::uuid[], $5::uuid[], $6::text[], $7::text[])
                as data(movement_id, overrode_rule_id, before, after)`,
        [
          accountId,
          normalizedUser,
          nowIso,
          changed.map((entry) => String(entry.row.id)),
          changed.map((entry) => nullableString(entry.row.matched_rule_id)),
          changed.map((entry) => JSON.stringify(entry.before)),
          changed.map((entry) => JSON.stringify(entry.after)),
        ],
      );
    } else if (changed.length === 1) {
      const entry = changed[0]!;
      await db.query(
        `update module_finances.movements
            set category_key = $2, nature = $3, recurring = $4, cost_type = $5,
                beneficiary = $6, reimbursable = $7, envelope_id = $8,
                updated_at = $9
          where id = $1 and account_id = $10`,
        [
          String(entry.row.id),
          entry.after.category_key,
          entry.after.nature,
          entry.after.recurring,
          entry.after.cost_type,
          entry.after.beneficiary,
          entry.after.reimbursable,
          entry.after.envelope_id,
          nowIso,
          accountId,
        ],
      );
      await db.query(
        `insert into module_finances.movement_decisions
           (movement_id, account_id, actor_id, action, overrode_rule_id, before, after, created_at)
         values ($1, $2, $3, 'override', $4, $5::jsonb, $6::jsonb, $7)`,
        [
          String(entry.row.id),
          accountId,
          normalizedUser,
          nullableString(entry.row.matched_rule_id),
          JSON.stringify(entry.before),
          JSON.stringify(entry.after),
          nowIso,
        ],
      );
    }

    let ruleUpdated = false;
    if (wantsRule && learnRulePossible) {
      const first = rows[0]!;
      const concept = distinct[0]!;
      const firstAfter = merged[0]!;
      const existing = await loadExactAccountRule(db, accountId, concept);
      const movement: ConfirmedMovement = {
        id: String(first.id),
        account_id: accountId,
        bank_account_id: String(first.bank_account_id),
        occurred_on: toDateOnly(first.occurred_on),
        concept: String(first.concept),
        amount_minor: Number(first.amount_minor),
        direction: Number(first.amount_minor) < 0 ? "debit" : "credit",
        category_key: firstAfter.category_key,
        nature: firstAfter.nature,
        recurring: firstAfter.recurring,
        cost_type: firstAfter.cost_type,
        beneficiary: firstAfter.beneficiary,
        reimbursable: firstAfter.reimbursable,
        envelope_id: firstAfter.envelope_id,
        matched_rule_id: null,
        learn_rule: true,
        category_variable: false,
        created_by: normalizedUser,
      };
      const learned = learnRuleFromConfirmation(
        movement,
        existing ? [{ ...existing, active: true }] : [],
        {
          now: nowIso,
          actorId: normalizedUser,
          ruleId: randomUUID(),
          pattern: concept,
          categoryVariable: false,
        },
      );
      await persistRuleLearnings(db, [learned], accountId, { activate: true });
      ruleUpdated = learned.action !== "none";
    }

    return {
      dry_run: false,
      matched_count: total,
      updated_count: total,
      rule_updated: ruleUpdated,
      distinct_concepts: distinct.length,
      learn_rule_possible: learnRulePossible,
      truncated: total > sample.length,
      sample,
    };
  });
}

/** Fixed page size of the cursor-paginated read used by MCP and reports. */
export const MOVEMENT_PAGE_SIZE = 50;

export const movementListQuerySchema = z
  .object({
    account_id: z.uuid().optional(),
    from: z.iso.date(),
    to: z.iso.date(),
    category_key: z
      .union([
        z.string().trim().min(1).max(64),
        z.array(z.string().trim().min(1).max(64)).min(1).max(20),
      ])
      .optional(),
    nature: natureSchema.optional(),
    recurring: recurringSchema.optional(),
    cost_type: costTypeSchema.optional(),
    beneficiary: beneficiarySchema.optional(),
    reimbursable: reimbursableSchema.optional(),
    envelope_id: z.uuid().optional(),
    cursor: z.string().min(1).max(512).optional(),
  })
  .strict()
  .refine((value) => value.from <= value.to, {
    message: "from must not be after to",
    path: ["from"],
  });

export type MovementListQueryInput = z.input<typeof movementListQuerySchema>;
export type MovementListQuery = z.output<typeof movementListQuerySchema>;

export interface MovementPage {
  movements: MovementView[];
  next_cursor: string | null;
}

interface CursorPosition {
  occurred_on: string;
  created_at: string;
  id: string;
}

function encodeCursor(row: Record<string, unknown>): string {
  const position: CursorPosition & { v: 1 } = {
    v: 1,
    occurred_on: toDateOnly(row.occurred_on),
    created_at: toIso(row.created_at),
    id: String(row.id),
  };
  return Buffer.from(JSON.stringify(position), "utf8").toString("base64url");
}

function decodeCursor(raw: string): CursorPosition {
  const invalid = () =>
    new DomainError("validation_failed", "Invalid movement cursor", { reason: "invalid_cursor" });
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  if (typeof parsed !== "object" || parsed === null) throw invalid();
  const cursor = parsed as Record<string, unknown>;
  if (
    cursor.v !== 1 ||
    typeof cursor.occurred_on !== "string" ||
    !DATE.test(cursor.occurred_on) ||
    typeof cursor.created_at !== "string" ||
    Number.isNaN(Date.parse(cursor.created_at)) ||
    typeof cursor.id !== "string" ||
    !UUID.test(cursor.id)
  ) {
    throw invalid();
  }
  return {
    occurred_on: cursor.occurred_on,
    created_at: cursor.created_at,
    id: cursor.id,
  };
}

/**
 * Confirmed movements visible to the caller, filtered by membership, date
 * range, account, category, closed attributes and envelope, paginated with an
 * opaque keyset cursor over `(occurred_on, created_at, id)` descending.
 */
export async function listMovementPage(
  deps: FinancesDeps,
  userId: string,
  rawQuery: unknown,
): Promise<MovementPage> {
  const normalizedUser = requireId(userId, "user id");
  const parsed = movementListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid movement query", parsed.error.flatten());
  }
  const query = parsed.data;
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  const categoryKeys =
    query.category_key === undefined
      ? null
      : Array.isArray(query.category_key)
        ? query.category_key
        : [query.category_key];
  const { rows } = await deps.db.query(
    `select mv.id, mv.import_id, mv.account_id, mv.bank_account_id, mv.occurred_on,
            mv.amount_minor, mv.currency, mv.concept, mv.normalized_concept,
            mv.category_key, mv.nature, mv.recurring, mv.cost_type, mv.beneficiary,
            mv.reimbursable, mv.envelope_id, mv.matched_rule_id, mv.occurrence,
            mv.created_at, mv.updated_at
       from module_finances.movements mv
       join module_finances.members m
         on m.account_id = mv.account_id
        and m.user_id = $1
        and m.state = 'active'
      where mv.occurred_on >= $2::date
        and mv.occurred_on <= $3::date
        and ($4::uuid is null or mv.account_id = $4)
        and ($5::text[] is null or mv.category_key = any($5::text[]))
        and ($6::text is null or mv.nature = $6)
        and ($7::text is null or mv.recurring = $7)
        and ($8::text is null or mv.cost_type = $8)
        and ($9::text is null or mv.beneficiary = $9)
        and ($10::text is null or mv.reimbursable = $10)
        and ($11::uuid is null or mv.envelope_id = $11)
        and ($12::date is null
             or (mv.occurred_on, mv.created_at, mv.id)
                < ($12::date, $13::timestamptz, $14::uuid))
      order by mv.occurred_on desc, mv.created_at desc, mv.id desc
      limit $15`,
    [
      normalizedUser,
      query.from,
      query.to,
      query.account_id ?? null,
      categoryKeys,
      query.nature ?? null,
      query.recurring ?? null,
      query.cost_type ?? null,
      query.beneficiary ?? null,
      query.reimbursable ?? null,
      query.envelope_id ?? null,
      cursor?.occurred_on ?? null,
      cursor?.created_at ?? null,
      cursor?.id ?? null,
      MOVEMENT_PAGE_SIZE + 1,
    ],
  );
  const hasMore = rows.length > MOVEMENT_PAGE_SIZE;
  const pageRows = rows.slice(0, MOVEMENT_PAGE_SIZE);
  return {
    movements: pageRows.map(toMovementView),
    next_cursor: hasMore && pageRows.length > 0 ? encodeCursor(pageRows[pageRows.length - 1]!) : null,
  };
}

/**
 * Accounts, bank accounts and envelopes the caller can import into. A viewer
 * still sees the accounts (marked with their role) so the page can explain
 * why extracting is disabled instead of hiding the module.
 */
export async function listImportOptions(
  deps: FinancesDeps,
  userId: string,
): Promise<ImportOptions> {
  const normalizedUser = requireId(userId, "user id");
  const { rows: accountRows } = await deps.db.query(
    `select a.id, a.name, a.base_currency, m.role
       from module_finances.accounts a
       join module_finances.members m
         on m.account_id = a.id
        and m.user_id = $1
        and m.state = 'active'
      where a.archived_at is null
      order by a.name asc, a.id asc`,
    [normalizedUser],
  );
  if (accountRows.length === 0) return { accounts: [], envelopes: [] };
  const accountIds = accountRows.map((row) => String(row.id));
  const { rows: bankRows } = await deps.db.query(
    `select id, account_id, name, institution, kind, currency, iban_last4
       from module_finances.bank_accounts
      where account_id = any($1::uuid[]) and archived_at is null
      order by name asc, id asc`,
    [accountIds],
  );
  const { rows: envelopeRows } = await deps.db.query(
    `select id, account_id, name, color_slot
       from module_finances.envelopes
      where account_id = any($1::uuid[]) and archived_at is null
      order by name asc, id asc`,
    [accountIds],
  );
  const bankAccounts = bankRows.map((row) => ({
    id: String(row.id),
    account_id: String(row.account_id),
    name: String(row.name),
    institution: nullableString(row.institution),
    kind: String(row.kind ?? "checking"),
    currency: String(row.currency).trim(),
    iban_last4: nullableString(row.iban_last4),
  }));
  return {
    accounts: accountRows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      base_currency: String(row.base_currency).trim(),
      role: String(row.role) as MemberRole,
      bank_accounts: bankAccounts
        .filter((bank) => bank.account_id === String(row.id))
        .map(({ account_id: _accountId, ...bank }) => bank),
    })),
    envelopes: envelopeRows.map((row) => ({
      id: String(row.id),
      account_id: String(row.account_id),
      name: String(row.name),
      color_slot: String(row.color_slot ?? "teal"),
    })),
  };
}
