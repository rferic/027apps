import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component, overrideComponent } from "./schemas";

/**
 * Finances' published contract (spec §11.1, task 11): members, statement
 * extraction, import confirmation and history, and the localized closed
 * catalogue. The bodies mirror the Finances package schemas; the Core cannot
 * import a module package, so the two are kept in step by hand and
 * `check:openapi` fails as soon as a route stops being documented.
 */

const isoStamp = z.iso.datetime();
const isoDate = z.iso.date();
const uuid = z.uuid();

export const financeMemberSchema = component(
  "FinanceMember",
  z
    .object({
      id: z.uuid(),
      account_id: z.uuid(),
      user_id: z.uuid().nullable(),
      role: z.enum(["owner", "member", "viewer"]),
      state: z.enum(["active", "left", "removed"]),
      display_name: z.string(),
      email: z.string().nullable(),
      joined_at: isoStamp.nullable(),
      left_at: isoStamp.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeMemberListSchema = component(
  "FinanceMemberList",
  z.object({ members: z.array(financeMemberSchema) }).strict(),
);

export const financeMemberResponseSchema = component(
  "FinanceMemberResponse",
  z.object({ member: financeMemberSchema }).strict(),
);

export const financeInviteMemberSchema = component(
  "FinanceInviteMember",
  z
    .object({
      email: z.string().trim().email().max(320),
      role: z.enum(["owner", "member", "viewer"]).optional(),
    })
    .strict(),
);

export const financeInviteResponseSchema = component(
  "FinanceInviteResponse",
  z.object({ message: z.string() }).strict(),
);

export const financeMemberRoleSchema = component(
  "FinanceMemberRole",
  z.object({ role: z.enum(["owner", "member", "viewer"]) }).strict(),
);

const financeConfidence = z.enum(["high", "medium", "low"]);

export const financeReviewRowSchema = component(
  "FinanceReviewRow",
  z
    .object({
      row_id: uuid,
      occurred_on: isoDate,
      amount_minor: z.number().int(),
      direction: z.enum(["debit", "credit"]),
      concept: z.string(),
      normalized_concept: z.string(),
      normalization_version: z.number().int(),
      category_key: z.string().nullable(),
      nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).nullable(),
      recurring: z.enum(["yes", "no"]).nullable(),
      cost_type: z.enum(["fixed", "variable"]).nullable(),
      beneficiary: z.enum(["me", "partner", "children", "household", "others"]).nullable(),
      reimbursable: z.enum(["yes", "no", "pending"]).nullable(),
      envelope_id: uuid.nullable(),
      matched_rule_id: uuid.nullable(),
      rule_source: z.enum(["rule", "silenced", "none"]),
      confidence: financeConfidence,
      confidence_reasons: z.array(z.string()),
      identical_in_batch: z.boolean(),
      occurrence: z.number().int().min(1),
      category_variable: z.boolean(),
      model_estimate: z.number().nullable(),
      balance_after_minor: z.number().int().nullable(),
    })
    .strict(),
);

const financeChecksumCheckSchema = z
  .object({
    key: z.enum(["balance", "total_in", "total_out"]),
    declared: z.number().int(),
    calculated: z.number().int(),
    difference: z.number().int(),
    ok: z.boolean(),
  })
  .strict();

const financeChecksumDeclaredSchema = z
  .object({
    opening_balance_minor: z.number().int().nullable(),
    closing_balance_minor: z.number().int().nullable(),
    total_in_minor: z.number().int().nullable(),
    total_out_minor: z.number().int().nullable(),
    period_start: isoDate.nullable(),
    period_end: isoDate.nullable(),
  })
  .strict();

export const financeChecksumSchema = component(
  "FinanceChecksum",
  z
    .object({
      status: z.enum(["ok", "mismatch", "unverifiable"]),
      ok: z.boolean().nullable(),
      ack_required: z.boolean(),
      opening_balance_minor: z.number().int().nullable(),
      closing_balance_minor: z.number().int().nullable(),
      declared: financeChecksumDeclaredSchema,
      calculated: z
        .object({
          sum_minor: z.number().int(),
          in_minor: z.number().int(),
          out_minor: z.number().int(),
        })
        .strict(),
      checks: z.array(financeChecksumCheckSchema),
      continuity: z
        .object({
          checked: z.number().int(),
          mismatches: z.number().int(),
          ok: z.boolean().nullable(),
        })
        .strict(),
      differences: z.record(z.string(), z.number()),
    })
    .strict(),
);

const financeImportProfileSchema = z
  .object({
    date_column: z.string(),
    date_format: z.string(),
    concept_column: z.string(),
    amount_sign: z.enum(["signed", "debit_credit"]),
    amount_column: z.string().nullable(),
    amount_decimal: z.enum([",", "."]),
    debit_column: z.string().nullable(),
    credit_column: z.string().nullable(),
    balance_column: z.string().nullable(),
    currency_column: z.string().nullable(),
    skip_rows: z.number().int(),
  })
  .strict();

export const financeStatementReviewSchema = component(
  "FinanceStatementReview",
  z
    .object({
      format: z.enum(["csv", "xlsx", "pdf"]),
      account_id: uuid,
      bank_account_id: uuid,
      period_start: isoDate,
      period_end: isoDate,
      currency: z.string().regex(/^[A-Z]{3}$/),
      rows: z.array(financeReviewRowSchema),
      row_count: z.number().int(),
      checksum: financeChecksumSchema,
      checksum_ok: z.boolean().nullable(),
      checksum_ack_required: z.boolean(),
      profile: financeImportProfileSchema.nullable(),
      profile_detected: z.boolean(),
      warnings: z.array(z.string()),
      dropped_rows: z.number().int(),
      already_imported_count: z.number().int(),
      already_imported_all: z.boolean(),
      review_token: z.string(),
      token_expires_at: isoStamp,
    })
    .strict(),
);

export const financeExtractionPlanChunkSchema = component(
  "FinanceExtractionPlanChunk",
  z
    .object({
      index: z.number().int().min(0),
      text: z.string(),
    })
    .strict(),
);

export const financeExtractionBaselineSchema = component(
  "FinanceExtractionBaseline",
  z
    .object({
      rows: z.array(
        z
          .object({
            source_row: z.number().int().min(1),
            occurred_on: isoDate,
            concept: z.string(),
            amount_minor: z.number().int(),
            balance_after_minor: z.number().int().nullable(),
            currency: z.string().nullable(),
          })
          .strict(),
      ),
      metadata: z
        .object({
          opening_balance_minor: z.number().int().nullable(),
          closing_balance_minor: z.number().int().nullable(),
          total_in_minor: z.number().int().nullable(),
          total_out_minor: z.number().int().nullable(),
          period_start: z.string().nullable(),
          period_end: z.string().nullable(),
        })
        .strict(),
    })
    .strict(),
);

export const financeExtractionPlanSchema = component(
  "FinanceExtractionPlan",
  z.union([
    z
      .object({
        mode: z.literal("single"),
      })
      .strict(),
    z
      .object({
        mode: z.literal("chunked"),
        extraction_id: uuid,
        plan_token: z.string(),
        expires_at: isoStamp,
        chunk_count: z.number().int().min(1),
        chunks: z.array(financeExtractionPlanChunkSchema),
        baseline: financeExtractionBaselineSchema.optional(),
      })
      .strict(),
  ]),
);

export const financeExtractionPartRequestSchema = component(
  "FinanceExtractionPartRequest",
  z
    .object({
      plan_token: z.string(),
      index: z.number().int().min(0),
      text: z.string(),
    })
    .strict(),
);

export const financeExtractionPartResponseSchema = component(
  "FinanceExtractionPartResponse",
  z
    .object({
      index: z.number().int().min(0),
      outcome: z.object({
        answers: z.array(z.record(z.string(), z.unknown())),
      }),
      part_token: z.string(),
      expires_at: isoStamp,
    })
    .strict(),
);

export const financeExtractionCompletePartSchema = component(
  "FinanceExtractionCompletePart",
  z
    .object({
      index: z.number().int().min(0),
      outcome: z.record(z.string(), z.unknown()),
      part_token: z.string(),
    })
    .strict(),
);

export const financeExtractionCompleteRequestSchema = component(
  "FinanceExtractionCompleteRequest",
  z
    .object({
      plan_token: z.string(),
      parts: z.array(financeExtractionCompletePartSchema).min(1),
      baseline: financeExtractionBaselineSchema.optional(),
    })
    .strict(),
);

export const financeConfirmRowSchema = component(
  "FinanceConfirmRow",
  z
    .object({
      row_id: uuid,
      occurred_on: isoDate,
      amount_minor: z.number().int(),
      concept: z.string().min(1).max(300),
      category_key: z.string().min(1).max(64).nullable().optional(),
      nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).nullable().optional(),
      recurring: z.enum(["yes", "no"]).nullable().optional(),
      cost_type: z.enum(["fixed", "variable"]).nullable().optional(),
      beneficiary: z.enum(["me", "partner", "children", "household", "others"]).nullable().optional(),
      reimbursable: z.enum(["yes", "no", "pending"]).nullable().optional(),
      envelope_id: uuid.nullable().optional(),
      occurrence: z.number().int().min(1).optional(),
      learn_rule: z.boolean().optional(),
    })
    .strict(),
);

export const financeConfirmImportSchema = component(
  "FinanceConfirmImport",
  z
    .object({
      review_token: z.string().min(1),
      rows: z.array(financeConfirmRowSchema).min(1),
      acknowledge_checksum: z.boolean().optional(),
      reason: z.enum(["mismatch", "unverifiable"]).nullable().optional(),
      idempotency_key: z.string().nullable().optional(),
    })
    .strict(),
);

export const financeBudgetGroupKeySchema = z.enum([
  "home",
  "utilities",
  "food",
  "vehicle",
  "health",
  "family",
  "leisure",
  "shopping",
  "finance",
  "otros",
]);

export const financeBudgetProgressSchema = component(
  "FinanceBudgetProgress",
  z
    .object({
      group_key: financeBudgetGroupKeySchema,
      month: z.string().regex(/^\d{4}-\d{2}$/),
      amount_minor: z.number().int(),
      spent_minor: z.number().int(),
      remaining_minor: z.number().int(),
      percent: z.number().int(),
      status: z.enum(["ok", "warning", "exceeded"]),
    })
    .strict(),
);

export const financeBudgetsResponseSchema = component(
  "FinanceBudgetsResponse",
  z
    .object({
      account_id: uuid,
      currency: z.string().regex(/^[A-Z]{3}$/),
      month: z.string().regex(/^\d{4}-\d{2}$/),
      budgets: z.array(financeBudgetProgressSchema),
    })
    .strict(),
);

export const financeBudgetsQuerySchema = component(
  "FinanceBudgetsQuery",
  z
    .object({
      account_id: uuid,
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      bank_account_id: uuid.optional(),
    })
    .strict(),
);

export const financeBudgetViewSchema = component(
  "FinanceBudgetView",
  z
    .object({
      account_id: uuid,
      group_key: financeBudgetGroupKeySchema,
      amount_minor: z.number().int().positive(),
      created_by: uuid.nullable(),
      updated_by: uuid.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeBudgetResponseSchema = component(
  "FinanceBudgetResponse",
  z.object({ budget: financeBudgetViewSchema }).strict(),
);

export const financeBudgetUpsertSchema = component(
  "FinanceBudgetUpsert",
  z.object({ amount_minor: z.number().int().positive() }).strict(),
);

export const financeBudgetAlertSchema = component(
  "FinanceBudgetAlert",
  z
    .object({
      group_key: financeBudgetGroupKeySchema,
      month: z.string().regex(/^\d{4}-\d{2}$/),
      amount_minor: z.number().int(),
      spent_minor: z.number().int(),
      percent: z.number().int(),
      status: z.enum(["warning", "exceeded"]),
    })
    .strict(),
);

export const financeRecurringSeriesSchema = component(
  "FinanceRecurringSeries",
  z
    .object({
      series_key: z.string().min(1).max(160),
      label: z.string(),
      category_key: z.string(),
      group_key: z.string(),
      source: z.enum(["detected", "marked"]),
      status: z.enum(["detected", "confirmed", "muted"]),
      confirmed: z.boolean(),
      muted: z.boolean(),
      frequency: z.enum(["weekly", "biweekly", "monthly", "quarterly", "annual"]),
      typical_interval_days: z.number().int().positive(),
      occurrence_count: z.number().int().positive(),
      first_seen_on: isoDate,
      last_seen_on: isoDate,
      next_estimated_on: isoDate,
      last_amount_minor: z.number().int().positive(),
      average_amount_minor: z.number().int().positive(),
      monthly_cost_minor: z.number().int().positive(),
      annual_cost_minor: z.number().int().positive(),
      price_changed: z.boolean(),
      price_trend: z.enum(["stable", "increase", "decrease"]),
    })
    .strict(),
);

export const financeRecurringResponseSchema = component(
  "FinanceRecurringResponse",
  z
    .object({
      account_id: uuid,
      currency: z.string().regex(/^[A-Z]{3}$/),
      monthly_total_minor: z.number().int().nonnegative(),
      annual_total_minor: z.number().int().nonnegative(),
      series: z.array(financeRecurringSeriesSchema),
    })
    .strict(),
);

export const financeRecurringQuerySchema = component(
  "FinanceRecurringQuery",
  z
    .object({
      account_id: uuid,
      include_muted: z.enum(["true", "false", "1", "0"]).optional(),
      bank_account_id: uuid.optional(),
    })
    .strict(),
);

export const financeRecurringOverrideSchema = component(
  "FinanceRecurringOverride",
  z
    .object({
      account_id: uuid,
      series_key: z.string().min(1).max(160),
      status: z.enum(["confirmed", "muted"]),
      updated_by: uuid.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeRecurringOverrideResponseSchema = component(
  "FinanceRecurringOverrideResponse",
  z.object({ override: financeRecurringOverrideSchema }).strict(),
);

export const financeRecurringStatusSchema = component(
  "FinanceRecurringStatus",
  z.object({ status: z.enum(["confirmed", "muted"]) }).strict(),
);

export const financeConfirmImportResponseSchema = component(
  "FinanceConfirmImportResponse",
  z
    .object({
      import_id: uuid,
      created: z.number().int(),
      skipped: z.array(
        z
          .object({
            row_id: uuid,
            reason: z.literal("already_imported"),
          })
          .strict(),
      ),
      budget_alerts: z.array(financeBudgetAlertSchema),
    })
    .strict(),
);

export const financeImportSchema = component(
  "FinanceImport",
  z
    .object({
      id: uuid,
      account_id: uuid,
      bank_account_id: uuid,
      period_start: isoDate,
      period_end: isoDate,
      currency: z.string().regex(/^[A-Z]{3}$/),
      movements_created: z.number().int(),
      movements_skipped: z.number().int(),
      movements_count: z.number().int(),
      ai_connector_id: uuid.nullable(),
      ai_model: z.string().nullable(),
      ai_prompt_version: z.string().nullable(),
      checksum_ok: z.boolean().nullable(),
      checksum_ack_reason: z.enum(["mismatch", "unverifiable"]).nullable(),
      created_by: uuid.nullable(),
      created_at: isoStamp,
    })
    .strict(),
);

export const financeImportListSchema = component(
  "FinanceImportList",
  z.object({ imports: z.array(financeImportSchema) }).strict(),
);

export const financeImportResponseSchema = component(
  "FinanceImportResponse",
  z.object({ import: financeImportSchema }).strict(),
);

export const financeMovementSchema = component(
  "FinanceMovement",
  z
    .object({
      id: uuid,
      import_id: uuid.nullable(),
      account_id: uuid,
      bank_account_id: uuid,
      occurred_on: isoDate,
      amount_minor: z.number().int(),
      currency: z.string().regex(/^[A-Z]{3}$/),
      concept: z.string(),
      normalized_concept: z.string(),
      category_key: z.string(),
      nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]),
      recurring: z.enum(["yes", "no"]),
      cost_type: z.enum(["fixed", "variable"]),
      beneficiary: z.enum(["me", "partner", "children", "household", "others"]),
      reimbursable: z.enum(["yes", "no", "pending"]),
      envelope_id: uuid.nullable(),
      matched_rule_id: uuid.nullable(),
      occurrence: z.number().int(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeMovementResponseSchema = component(
  "FinanceMovementResponse",
  z.object({ movement: financeMovementSchema }).strict(),
);

export const financeMovementCorrectionSchema = component(
  "FinanceMovementCorrection",
  z
    .object({
      category_key: z.string().min(1).max(64).optional(),
      nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
      recurring: z.enum(["yes", "no"]).optional(),
      cost_type: z.enum(["fixed", "variable"]).optional(),
      beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
      reimbursable: z.enum(["yes", "no", "pending"]).optional(),
      envelope_id: uuid.nullable().optional(),
    })
    .strict(),
);
overrideComponent("FinanceMovementCorrection", { minProperties: 1 });

export const financeMovementBulkRequestSchema = component(
  "FinanceMovementBulkRequest",
  z
    .object({
      account_id: uuid,
      filters: z
        .object({
          from: isoDate.optional(),
          to: isoDate.optional(),
          bank_account_id: uuid.optional(),
          categories: z.array(z.string().min(1).max(64)).max(69).optional(),
          concept: z.string().max(120).optional(),
          nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
          recurring: z.enum(["yes", "no"]).optional(),
          cost_type: z.enum(["fixed", "variable"]).optional(),
          beneficiary: z
            .enum(["me", "partner", "children", "household", "others"])
            .optional(),
          reimbursable: z.enum(["yes", "no", "pending"]).optional(),
          envelope_id: uuid.nullable().optional(),
          no_envelope: z.boolean().optional(),
        })
        .strict(),
      changes: z
        .object({
          category_key: z.string().min(1).max(64).optional(),
          nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
          recurring: z.enum(["yes", "no"]).optional(),
          cost_type: z.enum(["fixed", "variable"]).optional(),
          beneficiary: z
            .enum(["me", "partner", "children", "household", "others"])
            .optional(),
          reimbursable: z.enum(["yes", "no", "pending"]).optional(),
          envelope_id: uuid.nullable().optional(),
        })
        .strict(),
      learn_rule: z.boolean().optional(),
      dry_run: z.boolean().optional(),
    })
    .strict(),
);

export const financeMovementBulkResultSchema = component(
  "FinanceMovementBulkResult",
  z
    .object({
      dry_run: z.boolean(),
      matched_count: z.number().int().min(0),
      updated_count: z.number().int().min(0),
      rule_updated: z.boolean(),
      distinct_concepts: z.number().int().min(0),
      learn_rule_possible: z.boolean(),
      truncated: z.boolean(),
      sample: z.array(
        z
          .object({
            id: uuid,
            occurred_on: isoDate,
            concept: z.string(),
            amount_minor: z.number().int(),
            currency: z.string().regex(/^[A-Z]{3}$/),
            category_key: z.string(),
            normalized_concept: z.string(),
          })
          .strict(),
      ),
    })
    .strict(),
);

const financeCatalogueLocale = z.enum(["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"]);

export const financeCatalogueGroupSchema = component(
  "FinanceCatalogueGroup",
  z
    .object({
      key: z.string(),
      label: z.string(),
      sort_order: z.number().int(),
      color_slot: z.enum([
        "teal",
        "cyan",
        "amber",
        "orange",
        "rose",
        "emerald",
        "violet",
        "fuchsia",
        "blue",
        "sky",
        "slate",
        "red",
        "indigo",
        "lime",
      ]),
      icon: z.string(),
    })
    .strict(),
);

export const financeCatalogueLeafSchema = component(
  "FinanceCatalogueLeaf",
  z
    .object({
      key: z.string(),
      group_key: z.string(),
      direction: z.enum(["expense", "income", "internal"]),
      label: z.string(),
      sort_order: z.number().int(),
      icon: z.string(),
    })
    .strict(),
);

export const financeCatalogueSchema = component(
  "FinanceCatalogue",
  z
    .object({
      locale: financeCatalogueLocale,
      groups: z.array(financeCatalogueGroupSchema),
      leaves: z.array(financeCatalogueLeafSchema),
      categories: z.array(financeCatalogueLeafSchema),
      attribute_domains: z
        .object({
          nature: z.array(z.string()),
          recurring: z.array(z.string()),
          cost_type: z.array(z.string()),
          beneficiary: z.array(z.string()),
          reimbursable: z.array(z.string()),
        })
        .strict(),
    })
    .strict(),
);

export const financeConceptPatternSchema = component(
  "FinanceConceptPattern",
  z
    .object({
      id: uuid,
      pattern: z.string(),
      match: z.enum(["exact", "prefix"]),
      category_variable: z.boolean(),
      reason: z.string(),
      source: z.enum(["seed", "review", "panel"]),
      updated_by: uuid.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeConceptPatternListSchema = component(
  "FinanceConceptPatternList",
  z.object({ concepts: z.array(financeConceptPatternSchema) }).strict(),
);

export const financeConceptPatternUpdateSchema = component(
  "FinanceConceptPatternUpdate",
  z
    .object({
      category_variable: z.boolean(),
      reason: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
);

export const financeConceptPatternResponseSchema = component(
  "FinanceConceptPatternResponse",
  z.object({ concept: financeConceptPatternSchema }).strict(),
);

export const financeBankAccountSchema = component(
  "FinanceBankAccount",
  z
    .object({
      id: uuid,
      account_id: uuid,
      name: z.string(),
      institution: z.string().nullable(),
      kind: z.enum(["checking", "savings", "card", "cash"]),
      currency: z.string().regex(/^[A-Z]{3}$/),
      iban_last4: z.string().nullable(),
      statement_reminder_enabled: z.boolean(),
      archived_at: isoStamp.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeAccountSchema = component(
  "FinanceAccount",
  z
    .object({
      id: uuid,
      name: z.string(),
      base_currency: z.string().regex(/^[A-Z]{3}$/),
      role: z.enum(["owner", "member", "viewer"]).nullable(),
      is_member: z.boolean(),
      orphaned: z.boolean(),
      created_by: uuid.nullable(),
      archived_at: isoStamp.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
      bank_accounts: z.array(financeBankAccountSchema),
    })
    .strict(),
);

export const financeAccountListSchema = component(
  "FinanceAccountList",
  z.object({ accounts: z.array(financeAccountSchema) }).strict(),
);

export const financeAccountResponseSchema = component(
  "FinanceAccountResponse",
  z.object({ account: financeAccountSchema }).strict(),
);

export const financeCreateAccountSchema = component(
  "FinanceCreateAccount",
  z
    .object({
      name: z.string().trim().min(1).max(80),
      base_currency: z.string().regex(/^[A-Za-z]{3}$/),
      owner_email: z
        .string()
        .trim()
        .max(320)
        .regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/)
        .optional(),
    })
    .strict(),
);

export const financeAddBankAccountSchema = component(
  "FinanceAddBankAccount",
  z
    .object({
      name: z.string().trim().min(1).max(80),
      institution: z.string().trim().min(1).max(80).nullable().optional(),
      kind: z.enum(["checking", "savings", "card", "cash"]),
      currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
      iban_last4: z.string().regex(/^[A-Za-z0-9]{4}$/).nullable().optional(),
    })
    .strict(),
);

export const financeBankAccountListSchema = component(
  "FinanceBankAccountList",
  z.object({ bank_accounts: z.array(financeBankAccountSchema) }).strict(),
);

export const financeBankAccountResponseSchema = component(
  "FinanceBankAccountResponse",
  z.object({ bank_account: financeBankAccountSchema }).strict(),
);

export const financeBankAccountReminderSchema = component(
  "FinanceBankAccountReminder",
  z.object({ statement_reminder_enabled: z.boolean() }).strict(),
);

export const financeResetAccountSchema = component(
  "FinanceResetAccount",
  z.object({ confirm_name: z.string().trim().min(1).max(80) }).strict(),
);

export const financeResetAccountResponseSchema = component(
  "FinanceResetAccountResponse",
  z
    .object({
      account_id: uuid,
      deleted: z
        .object({
          movements: z.number().int(),
          imports: z.number().int(),
        })
        .strict(),
    })
    .strict(),
);

export const financeAssignOwnerSchema = component(
  "FinanceAssignOwner",
  z.object({ email: z.string().trim().email().max(320) }).strict(),
);

export const financeAssignOwnerResponseSchema = component(
  "FinanceAssignOwnerResponse",
  z.object({ message: z.string() }).strict(),
);

export const financeRuleSchema = component(
  "FinanceRule",
  z
    .object({
      id: uuid,
      account_id: uuid.nullable(),
      bank_account_id: uuid.nullable(),
      origin: z.enum(["confirmation", "manual"]),
      pattern: z.string(),
      match: z.enum(["exact", "prefix", "contains"]),
      amount_minor: z.number().int().nullable(),
      category_key: z.string(),
      nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]),
      recurring: z.enum(["yes", "no"]),
      cost_type: z.enum(["fixed", "variable"]),
      beneficiary: z.enum(["me", "partner", "children", "household", "others"]),
      reimbursable: z.enum(["yes", "no", "pending"]),
      envelope_id: uuid.nullable(),
      active: z.boolean(),
      precedence: z.number().int(),
      normalization_version: z.number().int(),
      hits: z.number().int(),
      last_hit_at: isoStamp.nullable(),
      learned_from: z.record(z.string(), z.unknown()).nullable(),
      created_by: uuid.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const financeRuleListSchema = component(
  "FinanceRuleList",
  z.object({ rules: z.array(financeRuleSchema) }).strict(),
);

export const financeRuleResponseSchema = component(
  "FinanceRuleResponse",
  z.object({ rule: financeRuleSchema }).strict(),
);

export const financeRuleUpdateSchema = component(
  "FinanceRuleUpdate",
  z
    .object({
      pattern: z.string().trim().min(1).max(300).optional(),
      category_key: z.string().trim().min(1).max(64).optional(),
      active: z.boolean().optional(),
    })
    .strict(),
);
overrideComponent("FinanceRuleUpdate", { minProperties: 1 });

export const financeRuleCreateSchema = component(
  "FinanceRuleCreate",
  z
    .object({
      account_id: uuid,
      pattern: z.string().trim().min(1).max(300),
      category_key: z.string().trim().min(1).max(64),
      match: z.enum(["exact", "prefix", "contains"]).optional(),
      nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
      recurring: z.enum(["yes", "no"]).optional(),
      cost_type: z.enum(["fixed", "variable"]).optional(),
      beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
      reimbursable: z.enum(["yes", "no", "pending"]).optional(),
      envelope_id: uuid.nullable().optional(),
      active: z.boolean().optional(),
    })
    .strict(),
);

export const financeReportGroupSchema = component(
  "FinanceReportGroup",
  z
    .object({
      key: z.string().nullable(),
      label: z.string().nullable(),
      amount_minor: z.number().int(),
      movement_count: z.number().int(),
    })
    .strict(),
);

export const financeReportCategoryTotalSchema = component(
  "FinanceReportCategoryTotal",
  z
    .object({
      category_key: z.string(),
      label: z.string().nullable(),
      amount_minor: z.number().int(),
      movement_count: z.number().int(),
    })
    .strict(),
);

export const financeReportCategoryGroupSchema = component(
  "FinanceReportCategoryGroup",
  z
    .object({
      key: z.string(),
      label: z.string().nullable(),
      amount_minor: z.number().int(),
      movement_count: z.number().int(),
      leaves: z.array(financeReportCategoryTotalSchema),
    })
    .strict(),
);

export const financeReportAttributeTotalSchema = component(
  "FinanceReportAttributeTotal",
  z
    .object({
      key: z.string(),
      amount_minor: z.number().int(),
      count: z.number().int(),
    })
    .strict(),
);

export const financeReportReimbursableSchema = component(
  "FinanceReportReimbursable",
  z
    .object({
      reimbursable: z.enum(["yes", "pending", "no"]),
      amount_minor: z.number().int(),
      movement_count: z.number().int(),
    })
    .strict(),
);

export const financeReportSpendingBlockSchema = component(
  "FinanceReportSpendingBlock",
  z
    .object({
      total_minor: z.number().int(),
      by_category: z.array(financeReportCategoryTotalSchema),
    })
    .strict(),
);

export const financeReportWorkBlockSchema = component(
  "FinanceReportWorkBlock",
  z
    .object({
      total_minor: z.number().int(),
      by_category: z.array(financeReportCategoryTotalSchema),
      by_reimbursable: z.array(financeReportReimbursableSchema),
    })
    .strict(),
);

export const financeReportMonthlySchema = component(
  "FinanceReportMonthlyAmount",
  z
    .object({
      month: z.string(),
      amount_minor: z.number().int(),
      movement_count: z.number().int(),
    })
    .strict(),
);

export const financeReportEnvelopeYearlySchema = component(
  "FinanceReportEnvelopeYearly",
  z
    .object({
      key: uuid.nullable(),
      label: z.string().nullable(),
      months: z.array(financeReportMonthlySchema),
      total_minor: z.number().int(),
      movement_count: z.number().int(),
    })
    .strict(),
);

export const financeReportMonthlyCategoryGroupSchema = component(
  "FinanceReportMonthlyCategoryGroup",
  z
    .object({
      key: z.string(),
      amount_minor: z.number().int(),
      count: z.number().int(),
    })
    .strict(),
);

export const financeReportMonthlyCategorySchema = component(
  "FinanceReportMonthlyCategory",
  z
    .object({
      month: z.string(),
      total_minor: z.number().int(),
      by_group: z.array(financeReportMonthlyCategoryGroupSchema),
    })
    .strict(),
);

export const financeReportYearlySchema = component(
  "FinanceReportYearly",
  z
    .object({
      year: z.number().int(),
      from: isoDate,
      to: isoDate,
      envelopes: z.array(financeReportEnvelopeYearlySchema),
    })
    .strict(),
);

export const financeReportSchema = component(
  "FinanceReport",
  z
    .object({
      from: isoDate,
      to: isoDate,
      group_by: z.enum(["category", "envelope", "beneficiary"]),
      personal_total_minor: z.number().int(),
      groups: z.array(financeReportGroupSchema),
      category_groups: z.array(financeReportCategoryGroupSchema),
      envelopes: z.array(financeReportGroupSchema),
      beneficiaries: z.array(financeReportGroupSchema),
      by_cost_type: z.array(financeReportAttributeTotalSchema),
      by_nature: z.array(financeReportAttributeTotalSchema),
      by_recurring: z.array(financeReportAttributeTotalSchema),
      by_reimbursable: z.array(financeReportAttributeTotalSchema),
      monthly_categories: z.array(financeReportMonthlyCategorySchema),
      yearly: financeReportYearlySchema,
      work: financeReportWorkBlockSchema,
      banca: financeReportSpendingBlockSchema,
      income: financeReportSpendingBlockSchema,
      internal: financeReportSpendingBlockSchema,
      currencies: z.array(z.string()),
    })
    .strict(),
);

/** Query of `GET /finances/report` and `/finances/report/export`. */
export const financeReportQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    group_by: z.enum(["category", "envelope", "beneficiary"]).optional(),
    categories: z.string().optional(),
    concept: z.string().max(120).optional(),
    nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
    recurring: z.enum(["yes", "no"]).optional(),
    cost_type: z.enum(["fixed", "variable"]).optional(),
    beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
    reimbursable: z.enum(["yes", "no", "pending"]).optional(),
    envelope: z.string().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    account_id: uuid.optional(),
    bank_account_id: uuid.optional(),
    locale: z.string().optional(),
  })
  .strict();


export const financeEnvelopeSchema = component(
  "FinanceEnvelope",
  z
    .object({
      id: uuid,
      account_id: uuid,
      name: z.string(),
      color_slot: z.string(),
    })
    .strict(),
);

export const financeEnvelopesResponseSchema = component(
  "FinanceEnvelopesResponse",
  z.object({ envelopes: z.array(financeEnvelopeSchema) }).strict(),
);

const financeEnvelopeColorSlot = z.enum([
  "teal",
  "indigo",
  "violet",
  "amber",
  "rose",
  "emerald",
  "sky",
  "slate",
]);

export const financeEnvelopeCreateSchema = component(
  "FinanceEnvelopeCreate",
  z
    .object({
      account_id: uuid,
      name: z.string().trim().min(1).max(60),
      color_slot: financeEnvelopeColorSlot.optional(),
    })
    .strict(),
);

export const financeEnvelopeUpdateSchema = component(
  "FinanceEnvelopeUpdate",
  z
    .object({
      id: uuid,
      name: z.string().trim().min(1).max(60).optional(),
      color_slot: financeEnvelopeColorSlot.optional(),
    })
    .strict(),
);
overrideComponent("FinanceEnvelopeUpdate", { minProperties: 2 });

export const financeEnvelopeResponseSchema = component(
  "FinanceEnvelopeResponse",
  z.object({ envelope: financeEnvelopeSchema }).strict(),
);

export const financeMovementListSchema = component(
  "FinanceMovementList",
  z
    .object({
      movements: z.array(financeMovementSchema),
      total: z.number().int(),
      totals: z.array(
        z
          .object({
            currency: z.string().regex(/^[A-Z]{3}$/),
            amount_minor: z.number().int(),
          })
          .strict(),
      ),
    })
    .strict(),
);

const financeMovementFilterQueryFields = {
  category: z.string().optional(),
  concept: z.string().max(120).optional(),
  nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
  recurring: z.enum(["yes", "no"]).optional(),
  cost_type: z.enum(["fixed", "variable"]).optional(),
  beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
  reimbursable: z.enum(["yes", "no", "pending"]).optional(),
  envelope_id: uuid.optional(),
};

export const financeMovementsQuerySchema = component(
  "FinanceMovementsQuery",
  z
    .object({
      account_id: uuid.optional(),
      bank_account_id: uuid.optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      ...financeMovementFilterQueryFields,
      no_envelope: z.enum(["true", "false", "1", "0"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      offset: z.coerce.number().int().min(0).optional(),
    })
    .strict(),
);

export const FINANCES_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/finances/accounts",
    summary: "Shared accounts and bank accounts visible to the caller.",
    scopes: ["finances:read"],
    response: financeAccountListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts",
    summary:
      "Create a shared account; the caller becomes its owner, or a panel admin may name another existing user by email. Requires Idempotency-Key.",
    scopes: ["finances:read_write"],
    request: financeCreateAccountSchema,
    response: financeAccountResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/archive",
    summary: "Archive a shared account (owner only); data is kept.",
    scopes: ["finances:read_write"],
    response: financeAccountResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/reset",
    summary:
      "Clear the imported data of a shared account (movements, import history and decisions; owner only, exact group name confirmation). Requires Idempotency-Key.",
    scopes: ["finances:read_write"],
    request: financeResetAccountSchema,
    response: financeResetAccountResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/owner",
    summary: "A super_admin assigns an owner to an orphaned account by email.",
    scopes: ["finances:read_write"],
    request: financeAssignOwnerSchema,
    response: financeAssignOwnerResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/accounts/{id}/bank-accounts",
    summary: "Bank accounts of a shared account visible to the caller.",
    scopes: ["finances:read"],
    response: financeBankAccountListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/bank-accounts",
    summary: "Add a bank account to a shared account (owner or member).",
    scopes: ["finances:read_write"],
    request: financeAddBankAccountSchema,
    response: financeBankAccountResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "patch",
    path: "/finances/accounts/{id}/bank-accounts/{bankId}",
    summary:
      "Turn the missing-statement reminder of one bank account on or off (owner or member).",
    scopes: ["finances:read_write"],
    request: financeBankAccountReminderSchema,
    response: financeBankAccountResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/rules",
    summary: "Rules visible to the caller, optionally filtered by account.",
    scopes: ["finances:read"],
    response: financeRuleListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/rules",
    summary: "Create a manual rule (owner or member). Requires Idempotency-Key.",
    scopes: ["finances:read_write"],
    request: financeRuleCreateSchema,
    response: financeRuleResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "patch",
    path: "/finances/rules/{id}",
    summary: "Edit a rule's pattern or category, or silence/reactivate it.",
    scopes: ["finances:read_write"],
    request: financeRuleUpdateSchema,
    response: financeRuleResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/finances/rules/{id}",
    summary: "Delete a manual rule only.",
    scopes: ["finances:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "get",
    path: "/finances/accounts/{id}/members",
    summary: "Members and roles of a shared account.",
    scopes: ["finances:read"],
    response: financeMemberListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/members",
    summary: "Add a registered person by email (owner); the response is generic.",
    scopes: ["finances:read_write"],
    request: financeInviteMemberSchema,
    response: financeInviteResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/accounts/{id}/members/{memberId}",
    summary: "Change a member's role (owner; never demote the last owner).",
    scopes: ["finances:read_write"],
    request: financeMemberRoleSchema,
    response: financeMemberResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/finances/accounts/{id}/members/{memberId}",
    summary: "Remove a member (owner; never the last owner).",
    scopes: ["finances:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/leave",
    summary: "Leave an account (owner/member; the last owner must transfer first).",
    scopes: ["finances:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/finances/extract",
    summary:
      "Extract a multipart statement (account_id, bank_account_id, file) into a client-side review plus signed review token, excluding movements already imported; writes only ai_usage. Legacy single-call contract kept for PDFs and old app builds; ?deterministic=1 skips AI and returns the deterministic parse marked with deterministic_fallback.",
    scopes: ["finances:read_write"],
    response: financeStatementReviewSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/extractions",
    summary:
      "Phase 1 of the stateless chunked extraction for CSV/XLSX statements: multipart account_id, bank_account_id and file. Returns mode single for PDFs or statements that should use /extract, or a signed short-lived plan token plus the chunk texts; stores nothing.",
    scopes: ["finances:read_write"],
    response: financeExtractionPlanSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/extractions/part",
    summary:
      "Phase 2 of the stateless chunked extraction: verifies the signed plan token, caller binding, chunk index and chunk hash, interprets one chunk and returns its validated outcome plus a signed part token; writes only ai_usage.",
    scopes: ["finances:read_write"],
    request: financeExtractionPartRequestSchema,
    response: financeExtractionPartResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/extractions/complete",
    summary:
      "Phase 3 of the stateless chunked extraction: verifies the plan and every part token, re-validates each outcome, merges in index order and returns the same client-side review and signed review token as /extract; stores nothing.",
    scopes: ["finances:read_write"],
    request: financeExtractionCompleteRequestSchema,
    response: financeStatementReviewSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/imports",
    summary:
      "Confirm the reviewed rows and review token in one transaction; requires Idempotency-Key. Returns any monthly budgets the import pushed past 80 % or 100 % in budget_alerts.",
    scopes: ["finances:read_write"],
    request: financeConfirmImportSchema,
    response: financeConfirmImportResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "get",
    path: "/finances/imports",
    summary: "Confirmed import history visible to the caller.",
    scopes: ["finances:read"],
    response: financeImportListSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/imports/{id}",
    summary: "One confirmed import with its movement counts.",
    scopes: ["finances:read"],
    response: financeImportResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/movements/{id}",
    summary:
      "Correct the classification of a confirmed movement (category, attributes and envelope only); records an audited override decision.",
    scopes: ["finances:read_write"],
    request: financeMovementCorrectionSchema,
    response: financeMovementResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/movements/bulk",
    summary:
      "Preview (dry_run) or apply one classification update to every movement of a group matching the movements-list filters, recording an audited override decision per changed movement and optionally updating the exact account-scope rule when all affected movements share one concept.",
    scopes: ["finances:read_write"],
    request: financeMovementBulkRequestSchema,
    response: financeMovementBulkResultSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/concepts",
    summary:
      "Concept dictionary with its category_variable flag, reason, actor and timestamps; optional category_variable filter.",
    scopes: ["finances:read"],
    response: financeConceptPatternListSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/concepts/{id}",
    summary:
      "Toggle a concept's category_variable flag and record the reason, actor and timestamp.",
    scopes: ["finances:read_write"],
    request: financeConceptPatternUpdateSchema,
    response: financeConceptPatternResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/catalogue",
    summary: "Closed category catalogue (14 groups, 69 leaves) and attribute domains in the request locale.",
    scopes: ["finances:read"],
    response: financeCatalogueSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/categories",
    summary: "Alias of /finances/catalogue for clients following the spec's original path.",
    scopes: ["finances:read"],
    response: financeCatalogueSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/budgets",
    summary:
      "Monthly budgets by personal-spending category group for a shared account, with the month's spending (optionally scoped to one bank_account_id of the group), remaining amount, percent and status (ok, warning at 80 %, exceeded at 100 %). Any active member may read.",
    scopes: ["finances:read"],
    query: financeBudgetsQuerySchema,
    response: financeBudgetsResponseSchema,
    auth: "session",
  },
  {
    method: "put",
    path: "/finances/budgets/{groupKey}",
    summary:
      "Create or replace the monthly budget of a personal-spending category group in the account base currency (owner or member; amount_minor > 0).",
    scopes: ["finances:read_write"],
    request: financeBudgetUpsertSchema,
    response: financeBudgetResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/finances/budgets/{groupKey}",
    summary:
      "Remove the monthly budget of a category group (owner or member); idempotent.",
    scopes: ["finances:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "get",
    path: "/finances/recurring",
    summary:
      "Recurring expenses and upcoming charges detected deterministically from confirmed personal-spending movements of the group (optionally scoped to one bank_account_id) or marked recurring: label, category, source (detected/marked), status (detected/confirmed/muted), frequency and typical interval, occurrences, last/average amount, monthly and annual cost, estimated next date, price-change trend. Any active member may read; muted series are hidden unless include_muted=true and totals always exclude them.",
    scopes: ["finances:read"],
    query: financeRecurringQuerySchema,
    response: financeRecurringResponseSchema,
    auth: "session",
  },
  {
    method: "put",
    path: "/finances/recurring/{seriesKey}",
    summary:
      "Confirm or mute a recurring series (owner or member); idempotent upsert of the manual status keyed by account and stable series key.",
    scopes: ["finances:read_write"],
    request: financeRecurringStatusSchema,
    response: financeRecurringOverrideResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/finances/recurring/{seriesKey}",
    summary: "Restore a recurring series to detected by removing its override (owner or member); idempotent.",
    scopes: ["finances:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "get",
    path: "/finances/report",
    summary:
      "Spending report for a period (common filters: multiple categories, concept substring, closed attributes, envelope, plus optional account_id and bank_account_id scope): consumption total excluding internal, work, banca and income, category groups with leaves ordered by magnitude, envelopes (including No envelope), beneficiaries, personal spending by cost type, nature, recurrence and reimbursable, monthly personal spending by category group (zero-filled and capped to the last 24 months), twelve monthly buckets per envelope and the work/banca/income/internal blocks.",
    scopes: ["finances:read"],
    query: financeReportQuerySchema,
    response: financeReportSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/report/export",
    summary: "CSV export of the spending report with the exact same filters and figures.",
    scopes: ["finances:read"],
    query: financeReportQuerySchema,
    response: z.string(),
    responseMediaType: "text/csv",
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/envelopes",
    summary: "Active report envelopes visible to the caller.",
    scopes: ["finances:read"],
    response: financeEnvelopesResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/envelopes",
    summary: "Create a report envelope in a shared account (owner or member). Requires Idempotency-Key.",
    scopes: ["finances:read_write"],
    request: financeEnvelopeCreateSchema,
    response: financeEnvelopeResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "patch",
    path: "/finances/envelopes",
    summary: "Edit a report envelope's name or colour (owner or member). Requires Idempotency-Key.",
    scopes: ["finances:read_write"],
    request: financeEnvelopeUpdateSchema,
    response: financeEnvelopeResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/movements",
    summary:
      "Confirmed movements visible to the caller, newest first, with optional date range, concept substring, category, closed attribute, envelope, account_id and bank_account_id filters.",
    scopes: ["finances:read"],
    query: financeMovementsQuerySchema,
    response: financeMovementListSchema,
    auth: "session",
  },
];
