import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component, overrideComponent } from "./schemas";

/**
 * Finances' published contract (spec §11.1, task 11): members, statement
 * extraction, import confirmation and history, and the localized closed
 * catalogue. The bodies mirror the Finanzas package schemas; the Core cannot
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
      review_token: z.string(),
      token_expires_at: isoStamp,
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

const financeCatalogueLocale = z.enum(["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"]);

export const financeCatalogueGroupSchema = component(
  "FinanceCatalogueGroup",
  z
    .object({
      key: z.string(),
      label: z.string(),
      sort_order: z.number().int(),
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

export const FINANZAS_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/finances/accounts/{id}/members",
    summary: "Members and roles of a shared account.",
    scopes: ["finanzas:read"],
    response: financeMemberListSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/members",
    summary: "Add a registered person by email (owner); the response is generic.",
    scopes: ["finanzas:read_write"],
    request: financeInviteMemberSchema,
    response: financeInviteResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/accounts/{id}/members/{memberId}",
    summary: "Change a member's role (owner; never demote the last owner).",
    scopes: ["finanzas:read_write"],
    request: financeMemberRoleSchema,
    response: financeMemberResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/finances/accounts/{id}/members/{memberId}",
    summary: "Remove a member (owner; never the last owner).",
    scopes: ["finanzas:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/finances/accounts/{id}/leave",
    summary: "Leave an account (owner/member; the last owner must transfer first).",
    scopes: ["finanzas:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "post",
    path: "/finances/extract",
    summary:
      "Extract a multipart statement (account_id, bank_account_id, file) into a client-side review plus signed review token; writes only ai_usage.",
    scopes: ["finanzas:read_write"],
    response: financeStatementReviewSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/finances/imports",
    summary:
      "Confirm the reviewed rows and review token in one transaction; requires Idempotency-Key.",
    scopes: ["finanzas:read_write"],
    request: financeConfirmImportSchema,
    response: financeConfirmImportResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "get",
    path: "/finances/imports",
    summary: "Confirmed import history visible to the caller.",
    scopes: ["finanzas:read"],
    response: financeImportListSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/imports/{id}",
    summary: "One confirmed import with its movement counts.",
    scopes: ["finanzas:read"],
    response: financeImportResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/movements/{id}",
    summary:
      "Correct the classification of a confirmed movement (category, attributes and envelope only); records an audited override decision.",
    scopes: ["finanzas:read_write"],
    request: financeMovementCorrectionSchema,
    response: financeMovementResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/concepts",
    summary:
      "Concept dictionary with its category_variable flag, reason, actor and timestamps; optional category_variable filter.",
    scopes: ["finanzas:read"],
    response: financeConceptPatternListSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/finances/concepts/{id}",
    summary:
      "Toggle a concept's category_variable flag and record the reason, actor and timestamp.",
    scopes: ["finanzas:read_write"],
    request: financeConceptPatternUpdateSchema,
    response: financeConceptPatternResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/catalogue",
    summary: "Closed category catalogue (14 groups, 60 leaves) and attribute domains in the request locale.",
    scopes: ["finanzas:read"],
    response: financeCatalogueSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/finances/categories",
    summary: "Alias of /finances/catalogue for clients following the spec's original path.",
    scopes: ["finanzas:read"],
    response: financeCatalogueSchema,
    auth: "session",
  },
];
