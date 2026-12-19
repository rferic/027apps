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
import { dedupeConcept, dedupeKey } from "./dedupe";
import { normalizeClassificationCoherence } from "./coherence";
import { budgetAlertsForImport, type BudgetAlert } from "./budgets";
import { conceptPatternFromRow, upsertConceptPatternFlag } from "./concepts";
import { deriveReviewKey, verifyReviewToken } from "./extraction/token";
import { ruleFromRow } from "./rule-row";
import {
  NORMALIZATION_VERSION,
  conceptPatternKey,
  isVariableConcept,
  learnRulesFromConfirmations,
  matchRule,
  normalizeConcept,
  type ConceptPattern,
  type ConfirmedMovement,
  type MovementInput,
  type Rule,
} from "./rules";

/**
 * Confirmation use case (spec §6.3, task 07).
 *
 * This is the first and only place that writes confirmed movements. The
 * reviewed rows live in the client and arrive with the signed metadata-only
 * review token. The use case verifies the token, validates every row, requires
 * an explicit checksum acknowledgement when the statement could not be squared,
 * deduplicates only against movements already stored (keeping identical rows
 * of the same batch distinct by occurrence ordinal) and writes the import
 * record, the movements and the learned rules in one transaction. Idempotency
 * uses the Core `withIdempotency` contract on `public.api_idempotency`.
 */

const natureSchema = z.enum(["one_off", "subscription", "refund", "fee", "transfer"]);
const recurringSchema = z.enum(["yes", "no"]);
const costTypeSchema = z.enum(["fixed", "variable"]);
const beneficiarySchema = z.enum(["me", "partner", "children", "household", "others"]);
const reimbursableSchema = z.enum(["yes", "no", "pending"]);

const confirmRowSchema = z
  .object({
    row_id: z.uuid(),
    occurred_on: z.iso.date(),
    amount_minor: z
      .number()
      .int()
      .refine((value) => value !== 0, { message: "amount_minor must not be zero" }),
    concept: z
      .string()
      .min(1)
      .max(300)
      .refine((value) => value.trim().length > 0, { message: "concept must not be blank" }),
    category_key: z.string().min(1).max(64).nullable().optional(),
    nature: natureSchema.nullable().optional(),
    recurring: recurringSchema.nullable().optional(),
    cost_type: costTypeSchema.nullable().optional(),
    beneficiary: beneficiarySchema.nullable().optional(),
    reimbursable: reimbursableSchema.nullable().optional(),
    envelope_id: z.uuid().nullable().optional(),
    /** Batch ordinal computed by extraction; absent rows fall back to batch order. */
    occurrence: z.number().int().min(1).optional(),
    learn_rule: z.boolean().optional(),
    /** true marks this concept variable; false remembers it and creates the rule. */
    category_variable: z.boolean().optional(),
  })
  .strict();

export const confirmImportSchema = z
  .object({
    review_token: z.string().min(1),
    rows: z.array(confirmRowSchema).min(1),
    acknowledge_checksum: z.boolean().optional(),
    reason: z.enum(["mismatch", "unverifiable"]).nullable().optional(),
    idempotency_key: z.string().nullable().optional(),
  })
  .strict();

export type ConfirmImportRowInput = z.input<typeof confirmRowSchema>;
export type ConfirmImportInput = z.input<typeof confirmImportSchema>;
export type CheckedConfirmImportInput = z.output<typeof confirmImportSchema>;

export interface ConfirmImportSkippedRow {
  row_id: string;
  reason: "already_imported";
}

export interface ConfirmImportResult {
  import_id: string;
  created: number;
  skipped: ConfirmImportSkippedRow[];
  /** Monthly budgets this import pushed past 80 % or 100 %; empty when none. */
  budget_alerts: BudgetAlert[];
}

export interface ConfirmImportDeps {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  now?: () => Date;
  /** `SETTINGS_ENCRYPTION_KEY`; tokens fail closed without it. */
  settingsEncryptionKey?: string;
  /** Defaults to the Core adapter over `public.api_idempotency`. */
  idempotencyStore?: IdempotencyStore;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
const IDEMPOTENCY_ENDPOINT = "finances/imports";

function run<T>(deps: ConfirmImportDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function nowOf(deps: ConfirmImportDeps): Date {
  return deps.now?.() ?? new Date();
}

function rowIdsOf(value: unknown): string[] {
  if (
    typeof value !== "object" ||
    value === null ||
    !Array.isArray((value as { rows?: unknown }).rows)
  ) {
    return [];
  }
  const rows = (value as { rows: unknown[] }).rows;
  const ids: string[] = [];
  for (const row of rows) {
    if (
      typeof row === "object" &&
      row !== null &&
      typeof (row as { row_id?: unknown }).row_id === "string"
    ) {
      ids.push(String((row as { row_id: string }).row_id));
    }
  }
  return [...new Set(ids)];
}

function validationError(
  message: string,
  rowIds: string[],
  extra: Record<string, unknown> = {},
): DomainError {
  return new DomainError("validation_failed", message, {
    reason: "invalid_rows",
    row_ids: rowIds,
    ...extra,
  });
}

function invalidReviewToken(): DomainError {
  return new DomainError("conflict", "The review token is not valid", { reason: "review_expired" });
}

function parseTokenPayload(payload: ReturnType<typeof verifyReviewToken>) {
  if (
    !UUID.test(payload.account_id) ||
    !UUID.test(payload.bank_account_id) ||
    !UUID.test(payload.user_id) ||
    !ISO_DATE.test(payload.period_start) ||
    !ISO_DATE.test(payload.period_end) ||
    !CURRENCY.test(payload.currency) ||
    (payload.checksum_ok !== null && typeof payload.checksum_ok !== "boolean") ||
    !Number.isInteger(payload.row_count) ||
    payload.row_count < 0
  ) {
    throw invalidReviewToken();
  }
  return payload;
}

function requireEncryptionKey(deps: ConfirmImportDeps): Buffer {
  if (!deps.settingsEncryptionKey) {
    throw new DomainError("internal", "The review signing key is not configured", {
      reason: "review_token_unavailable",
    });
  }
  const key = deriveReviewKey(deps.settingsEncryptionKey);
  if (!key) {
    throw new DomainError("internal", "The review signing key is not usable", {
      reason: "review_token_unavailable",
    });
  }
  return key;
}

async function existingCounts(
  db: QueryClient,
  bankAccountId: string,
  keys: string[],
): Promise<Map<string, number>> {
  const { rows } = await db.query(
    `select dedupe_key, count(*)::int as total
       from module_finances.movements
      where bank_account_id = $1 and dedupe_key = any($2::char(64)[])
      group by dedupe_key`,
    [bankAccountId, keys],
  );
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(String(row.dedupe_key).trim(), Number(row.total));
  }
  return counts;
}

async function loadRules(
  db: QueryClient,
  accountId: string,
  bankAccountId: string,
): Promise<Rule[]> {
  const { rows } = await db.query(
    `select id, account_id, bank_account_id, origin, pattern, match, amount_minor,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            envelope_id, active, precedence, normalization_version, hits, last_hit_at,
            learned_from, created_by, created_at, updated_at
       from module_finances.rules
      where account_id = $1 and (bank_account_id is null or bank_account_id = $2)`,
    [accountId, bankAccountId],
  );
  return rows.map(ruleFromRow);
}

async function loadConceptPatterns(db: QueryClient): Promise<ConceptPattern[]> {
  const { rows } = await db.query(
    `select id, pattern, match, category_variable, reason, source,
            updated_by, created_at, updated_at
       from module_finances.concept_patterns
      order by pattern asc, match asc`,
  );
  return rows.map(conceptPatternFromRow);
}

/**
 * Persists the rule decisions of confirmation or bulk reclassification with the
 * exact `module_finances.rules` shape. Bulk reclassification passes
 * `activate: true` so the updated exact account-scope rule keeps classifying
 * future imports even if it had been silenced before.
 */
export async function persistRuleLearnings(
  db: QueryClient,
  results: ReturnType<typeof learnRulesFromConfirmations>["results"],
  accountId: string,
  options: { activate?: boolean } = {},
): Promise<void> {
  for (const result of results) {
    const rule = result.rule;
    if (!rule) continue;
    if (result.action === "created") {
      await db.query(
        `insert into module_finances.rules
           (id, account_id, bank_account_id, origin, pattern, match, amount_minor,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            envelope_id, active, precedence, normalization_version, hits, last_hit_at,
            learned_from, created_by, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
                 $16, $17, $18, $19, $20::jsonb, $21, $22, $23)`,
        [
          rule.id,
          rule.account_id,
          rule.bank_account_id,
          rule.origin,
          rule.pattern,
          rule.match,
          rule.amount_minor,
          rule.category_key,
          rule.nature,
          rule.recurring,
          rule.cost_type,
          rule.beneficiary,
          rule.reimbursable,
          rule.envelope_id,
          rule.active,
          rule.precedence,
          rule.normalization_version,
          rule.hits,
          rule.last_hit_at,
          rule.learned_from ? JSON.stringify(rule.learned_from) : null,
          rule.created_by,
          rule.created_at,
          rule.updated_at,
        ],
      );
    } else if (result.action === "updated") {
      const active = options.activate === true ? true : rule.active;
      await db.query(
        `update module_finances.rules
            set category_key = $2, nature = $3, recurring = $4, cost_type = $5,
                beneficiary = $6, reimbursable = $7, envelope_id = $8,
                learned_from = $9::jsonb, hits = $10, last_hit_at = $11, updated_at = $12,
                active = $14
          where id = $1 and account_id = $13`,
        [
          rule.id,
          rule.category_key,
          rule.nature,
          rule.recurring,
          rule.cost_type,
          rule.beneficiary,
          rule.reimbursable,
          rule.envelope_id,
          rule.learned_from ? JSON.stringify(rule.learned_from) : null,
          rule.hits,
          rule.last_hit_at,
          rule.updated_at,
          accountId,
          active,
        ],
      );
    }
  }
}

function ruleTargetSignature(movement: ConfirmedMovement): string {
  return [
    movement.category_key,
    movement.nature,
    movement.recurring,
    movement.cost_type,
    movement.beneficiary,
    movement.reimbursable,
    movement.envelope_id ?? "",
  ].join("|");
}

/**
 * One rule per concept: when confirmed movements sharing a normalised concept
 * ask to learn different destinations, none of them teaches the rule so the
 * single account-scope rule can never be overwritten into a conflicting state.
 * Identical destinations keep the normal feedback path (and its hit counting).
 */
export function movementsForRuleLearning(
  confirmed: readonly ConfirmedMovement[],
): ConfirmedMovement[] {
  const byConcept = new Map<string, ConfirmedMovement[]>();
  for (const movement of confirmed) {
    if (movement.learn_rule === false) continue;
    const pattern = normalizeConcept(movement.concept);
    const list = byConcept.get(pattern);
    if (list) list.push(movement);
    else byConcept.set(pattern, [movement]);
  }
  const conflicting = new Set<string>();
  for (const [pattern, movements] of byConcept) {
    const targets = new Set(movements.map(ruleTargetSignature));
    if (targets.size > 1) conflicting.add(pattern);
  }
  if (conflicting.size === 0) return [...confirmed];
  return confirmed.map((movement) =>
    conflicting.has(normalizeConcept(movement.concept))
      ? { ...movement, learn_rule: false }
      : movement,
  );
}

async function requireAccountAccess(
  db: QueryClient,
  userId: string,
  accountId: string,
  bankAccountId: string,
  currency: string,
): Promise<void> {
  const { rows: membership } = await db.query(
    `select role
       from module_finances.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  if (!membership[0]) throw new DomainError("not_found");
  if (String(membership[0].role) === "viewer") throw new DomainError("forbidden");

  const { rows: bankRows } = await db.query(
    `select id, currency
       from module_finances.bank_accounts
      where id = $1 and account_id = $2 and archived_at is null`,
    [bankAccountId, accountId],
  );
  if (!bankRows[0]) throw new DomainError("not_found");
  const bankCurrency = String(bankRows[0].currency).trim();
  if (bankCurrency !== currency) {
    throw new DomainError("validation_failed", "The statement currency does not match the account", {
      reason: "currency_mismatch",
      expected_currency: bankCurrency,
    });
  }
}

function checksumAcknowledgement(
  checksumOk: boolean | null,
  input: CheckedConfirmImportInput,
): "mismatch" | "unverifiable" | null {
  if (checksumOk === true) return null;
  const expected = checksumOk === false ? "mismatch" : "unverifiable";
  if (input.acknowledge_checksum !== true || input.reason !== expected) {
    throw new DomainError("conflict", "The checksum must be acknowledged before confirming", {
      reason: "checksum_ack_required",
      expected_reason: expected,
    });
  }
  return expected;
}

async function validateRowsAgainstDatabase(
  db: QueryClient,
  accountId: string,
  rows: CheckedConfirmImportInput["rows"],
): Promise<void> {
  const { rows: categoryRows } = await db.query("select key from module_finances.categories");
  const categories = new Set(categoryRows.map((row) => String(row.key)));

  const invalid: string[] = [];
  for (const row of rows) {
    const category = row.category_key!;
    if (
      !row.nature ||
      !row.recurring ||
      !row.cost_type ||
      !row.beneficiary ||
      !row.reimbursable
    ) {
      invalid.push(row.row_id);
      continue;
    }
    if (!categories.has(category)) {
      invalid.push(row.row_id);
      continue;
    }
    if (category === "internal.transfer" && row.nature !== "transfer") {
      invalid.push(row.row_id);
      continue;
    }
    if (
      (row.reimbursable === "yes" || row.reimbursable === "pending") &&
      !category.startsWith("trabajo.")
    ) {
      invalid.push(row.row_id);
    }
  }
  if (invalid.length > 0) {
    throw validationError("Some rows do not belong to the category catalogue", invalid);
  }

  const envelopeIds = [
    ...new Set(
      rows
        .map((row) => row.envelope_id)
        .filter((value): value is string => typeof value === "string"),
    ),
  ];
  if (envelopeIds.length === 0) return;
  const { rows: envelopeRows } = await db.query(
    `select id
       from module_finances.envelopes
      where account_id = $1 and id = any($2::uuid[])`,
    [accountId, envelopeIds],
  );
  const found = new Set(envelopeRows.map((row) => String(row.id)));
  const badEnvelopes = rows
    .filter((row) => row.envelope_id && !found.has(row.envelope_id))
    .map((row) => row.row_id);
  if (badEnvelopes.length > 0) {
    throw validationError("Some rows name an envelope outside this account", badEnvelopes);
  }
}

interface PendingMovement {
  row: CheckedConfirmImportInput["rows"][number];
  dedupe_concept: string;
  dedupe_key: string;
  occurrence: number;
  normalized_concept: string;
  normalization_version: number;
  matched_rule_id: string | null;
  category_variable: boolean;
}

function planMovements(
  rows: CheckedConfirmImportInput["rows"],
  accountId: string,
  bankAccountId: string,
  existing: Map<string, number>,
  rules: Rule[],
  conceptPatterns: readonly ConceptPattern[],
): { pending: PendingMovement[]; skipped: ConfirmImportSkippedRow[] } {
  const pending: PendingMovement[] = [];
  const skipped: ConfirmImportSkippedRow[] = [];
  const perKeySeen = new Map<string, number>();

  for (const row of rows) {
    const key = dedupeKey({
      account_id: accountId,
      bank_account_id: bankAccountId,
      occurred_on: row.occurred_on,
      amount_minor: row.amount_minor,
      concept: row.concept,
    });
    const seen = perKeySeen.get(key) ?? 0;
    const position = row.occurrence ?? seen + 1;
    perKeySeen.set(key, Math.max(seen, position));
    const alreadyStored = existing.get(key) ?? 0;
    if (position <= alreadyStored) {
      skipped.push({ row_id: row.row_id, reason: "already_imported" });
      continue;
    }

    const movement: MovementInput = {
      account_id: accountId,
      bank_account_id: bankAccountId,
      occurred_on: row.occurred_on,
      concept: row.concept,
      amount_minor: row.amount_minor,
      direction: row.amount_minor < 0 ? "debit" : "credit",
    };
    const matched = matchRule(movement, rules);
    if (matched.normalized_concept.length === 0) {
      throw validationError("Some rows have no normalisable concept", [row.row_id]);
    }
    const categoryVariable =
      row.category_variable === undefined
        ? isVariableConcept(row.concept, conceptPatterns)
        : row.category_variable;
    pending.push({
      row,
      dedupe_concept: dedupeConcept(row.concept),
      dedupe_key: key,
      occurrence: position,
      normalized_concept: matched.normalized_concept,
      normalization_version: matched.normalization_version,
      matched_rule_id: matched.rule?.id ?? null,
      category_variable: categoryVariable,
    });
  }
  return { pending, skipped };
}

async function confirmInTransaction(
  deps: ConfirmImportDeps,
  userId: string,
  input: CheckedConfirmImportInput,
  payload: ReturnType<typeof parseTokenPayload>,
  now: Date,
): Promise<ConfirmImportResult> {
  const accountId = payload.account_id.toLowerCase();
  const bankAccountId = payload.bank_account_id.toLowerCase();
  const checksumOk = payload.checksum_ok;

  return run(deps, async (db) => {
    await requireAccountAccess(db, userId, accountId, bankAccountId, payload.currency);
    await db.query("select pg_advisory_xact_lock(hashtext($1))", [
      `finances:imports:${bankAccountId}`,
    ]);

    const rows = input.rows;
    const uncategorised = rows
      .filter((row) => row.category_key === null || row.category_key === undefined)
      .map((row) => row.row_id);
    if (uncategorised.length > 0) {
      throw new DomainError("conflict", "Some rows have no category", {
        reason: "uncategorised_movements",
        row_ids: uncategorised,
      });
    }
    await validateRowsAgainstDatabase(db, accountId, rows);
    const ackReason = checksumAcknowledgement(checksumOk, input);

    const keys = [
      ...new Set(
        rows.map((row) =>
          dedupeKey({
            account_id: accountId,
            bank_account_id: bankAccountId,
            occurred_on: row.occurred_on,
            amount_minor: row.amount_minor,
            concept: row.concept,
          }),
        ),
      ),
    ];
    const existing = await existingCounts(db, bankAccountId, keys);
    const rules = await loadRules(db, accountId, bankAccountId);
    const conceptPatterns = await loadConceptPatterns(db);
    const { pending, skipped } = planMovements(
      rows,
      accountId,
      bankAccountId,
      existing,
      rules,
      conceptPatterns,
    );

    const nowIso = now.toISOString();
    const { rows: importRows } = await db.query(
      `insert into module_finances.imports
         (account_id, bank_account_id, period_start, period_end, currency,
          movements_created, movements_skipped, ai_connector_id, ai_model,
          ai_prompt_version, checksum_ok, checksum_ack_reason, created_by, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       returning id`,
      [
        accountId,
        bankAccountId,
        payload.period_start,
        payload.period_end,
        payload.currency,
        pending.length,
        skipped.length,
        payload.connector_id,
        payload.model,
        payload.prompt_version,
        checksumOk,
        ackReason,
        userId,
        nowIso,
      ],
    );
    const importId = String(importRows[0]!.id);

    const confirmed: ConfirmedMovement[] = [];
    for (const movement of pending) {
      const movementId = randomUUID();
      const row = movement.row;
      const categoryKey = row.category_key!;
      const nature = row.nature!;
      const recurring = row.recurring!;
      const costType = row.cost_type!;
      const beneficiary = row.beneficiary!;
      const reimbursable = row.reimbursable!;
      if (row.category_variable !== undefined) {
        await upsertConceptPatternFlag(db, {
          pattern: conceptPatternKey(row.concept),
          categoryVariable: row.category_variable,
          reason: row.category_variable
            ? "Marked as a variable category in the review"
            : "Remembered as a fixed category in the review",
          source: "review",
          actorId: userId,
          now: nowIso,
        });
      }
      await db.query(
        `insert into module_finances.movements
           (id, import_id, account_id, bank_account_id, occurred_on, amount_minor, currency,
            concept, normalized_concept, dedupe_concept, normalization_version,
            category_key, nature, recurring, cost_type, beneficiary, reimbursable,
            envelope_id, matched_rule_id, dedupe_key, occurrence, created_by,
            created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                 $17, $18, $19, $20, $21, $22, $23, $23)`,
        [
          movementId,
          importId,
          accountId,
          bankAccountId,
          row.occurred_on,
          row.amount_minor,
          payload.currency,
          row.concept,
          movement.normalized_concept,
          movement.dedupe_concept,
          movement.normalization_version,
          categoryKey,
          nature,
          recurring,
          costType,
          beneficiary,
          reimbursable,
          row.envelope_id ?? null,
          movement.matched_rule_id,
          movement.dedupe_key,
          movement.occurrence,
          userId,
          nowIso,
        ],
      );
      confirmed.push({
        id: movementId,
        account_id: accountId,
        bank_account_id: bankAccountId,
        occurred_on: row.occurred_on,
        concept: row.concept,
        amount_minor: row.amount_minor,
        direction: row.amount_minor < 0 ? "debit" : "credit",
        normalization_version: NORMALIZATION_VERSION,
        category_key: categoryKey,
        nature,
        recurring,
        cost_type: costType,
        beneficiary,
        reimbursable,
        envelope_id: row.envelope_id ?? null,
        matched_rule_id: movement.matched_rule_id,
        category_variable: movement.category_variable,
        ...(row.learn_rule === undefined ? {} : { learn_rule: row.learn_rule }),
        created_by: userId,
      });
    }

    if (confirmed.length > 0) {
      const learnings = movementsForRuleLearning(confirmed);
      const learned = learnRulesFromConfirmations(learnings, rules, {
        now: nowIso,
        actorId: userId,
        conceptPatterns,
      });
      await persistRuleLearnings(db, learned.results, accountId);
    }

    const budgetAlerts = await budgetAlertsForImport(
      db,
      accountId,
      confirmed.map((movement) => ({
        occurred_on: movement.occurred_on,
        amount_minor: movement.amount_minor,
        nature: movement.nature,
        category_key: movement.category_key,
      })),
    );

    return { import_id: importId, created: pending.length, skipped, budget_alerts: budgetAlerts };
  });
}

/**
 * Confirms a reviewed statement in one transaction. `idempotency_key`, when
 * present, is trimmed and bounded like the API door and scoped to the caller
 * and `finances/imports`; a replay returns the stored answer unchanged.
 */
export async function confirmImport(
  deps: ConfirmImportDeps,
  userId: string,
  input: ConfirmImportInput,
): Promise<ConfirmImportResult> {
  if (!UUID.test(userId)) throw new DomainError("validation_failed", "invalid user id");
  const rawToken =
    typeof input === "object" && input !== null
      ? (input as { review_token?: unknown }).review_token
      : undefined;
  if (typeof rawToken !== "string" || rawToken.length === 0) throw invalidReviewToken();

  const reviewKey = requireEncryptionKey(deps);
  const now = nowOf(deps);
  const payload = parseTokenPayload(
    verifyReviewToken(rawToken, reviewKey, {
      now,
      expected: { user_id: userId },
    }),
  );

  const parsed = confirmImportSchema.safeParse(input);
  if (!parsed.success) {
    throw validationError("Invalid import confirmation", rowIdsOf(input), {
      issues: parsed.error.issues.length,
    });
  }
  const checked: CheckedConfirmImportInput = {
    ...parsed.data,
    // Legacy clients and AI proposals may send a contradictory subscription;
    // normalise it so stored movements always keep the invariant (spec §5.2).
    rows: parsed.data.rows.map((row) => {
      const next = normalizeClassificationCoherence({
        nature: row.nature ?? null,
        recurring: row.recurring ?? null,
        cost_type: row.cost_type ?? null,
      });
      if (
        next.recurring === (row.recurring ?? null) &&
        next.cost_type === (row.cost_type ?? null)
      ) {
        return row;
      }
      return {
        ...row,
        nature: next.nature,
        recurring: next.recurring,
        cost_type: next.cost_type,
      };
    }),
  };
  const selectedIds = new Set<string>();
  for (const row of checked.rows) {
    if (selectedIds.has(row.row_id)) {
      throw validationError("A row id is repeated in the batch", [row.row_id]);
    }
    selectedIds.add(row.row_id);
  }
  if (checked.rows.length > payload.row_count) {
    throw validationError(
      "The import confirmation has more rows than the review",
      checked.rows.map((row) => row.row_id),
    );
  }

  const idempotencyKey = parseIdempotencyKey(checked.idempotency_key);
  if (!idempotencyKey) {
    return confirmInTransaction(deps, userId, checked, payload, now);
  }
  const store = deps.idempotencyStore ?? createPostgresIdempotencyStore(deps.db);
  const fingerprintPayload = {
    review_token: checked.review_token,
    rows: checked.rows,
    acknowledge_checksum: checked.acknowledge_checksum,
    reason: checked.reason,
  };
  return withIdempotency(
    store,
    {
      callerKind: "delegated",
      callerId: userId,
      endpoint: IDEMPOTENCY_ENDPOINT,
      key: idempotencyKey,
    },
    fingerprintPayload,
    () => confirmInTransaction(deps, userId, checked, payload, now),
  );
}
