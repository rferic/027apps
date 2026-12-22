import { z } from "zod";

/**
 * Edge validation for the Documents API (spec 2026-12-14 §10.1). Every body
 * schema is strict, so unknown fields — including any attempt to send file
 * paths, attachment metadata or bytes — are rejected with `validation_failed`
 * before the use case runs. The module has no file routes.
 */
const isoDate = z.iso.date();
const nullableDate = isoDate.nullable().optional();

export const documentStateSchema = z.enum(["pending", "in_progress", "renewed"]);
/** Deprecated client field from the removed shared-visibility model: accepted and ignored. */
const legacyVisibilitySchema = z.string().max(32).optional();
export const documentExpiryStatusSchema = z.enum([
  "none",
  "expired",
  "due_7",
  "due_30",
  "due_60",
  "ok",
]);

export const listDocumentsQuerySchema = z
  .object({
    holder_id: z.uuid().optional(),
    category_key: z.string().trim().min(1).max(64).optional(),
    group_key: z.string().trim().min(1).max(64).optional(),
    state: documentStateSchema.optional(),
    expiry_status: documentExpiryStatusSchema.optional(),
    sort: z.enum(["expiry", "category"]).optional(),
    include_archived: z.enum(["true", "false"]).optional(),
    q: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(512).optional(),
    locale: z.string().max(16).optional(),
  })
  .strict();

export const createDocumentSchema = z
  .object({
    holder_id: z.uuid(),
    category_key: z.string().trim().min(1).max(64),
    subject: z.string().trim().max(60).nullable().optional(),
    issuer: z.string().trim().max(80).nullable().optional(),
    number: z.string().max(200).nullable().optional(),
    issued_on: nullableDate,
    expires_on: nullableDate,
    visibility: legacyVisibilitySchema,
    state: documentStateSchema.optional(),
    alerts_enabled: z.boolean().optional(),
  })
  .strict();

export const updateDocumentSchema = z
  .object({
    category_key: z.string().trim().min(1).max(64).optional(),
    subject: z.string().trim().max(60).nullable().optional(),
    issuer: z.string().trim().max(80).nullable().optional(),
    number: z.string().max(200).nullable().optional(),
    issued_on: nullableDate,
    expires_on: nullableDate,
    visibility: legacyVisibilitySchema,
    state: documentStateSchema.optional(),
    alerts_enabled: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "at least one field is required",
  });

export const renewalSchema = z
  .object({
    action: z.enum(["start", "finish", "cancel"]),
    expires_on: isoDate.nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.action === "finish" && (value.expires_on === undefined || value.expires_on === null)) {
      ctx.addIssue({
        code: "custom",
        path: ["expires_on"],
        message: "expires_on is required to finish a renewal",
      });
    }
  });

export const archiveSchema = z.object({ archived: z.boolean() }).strict();

/** Action routes with no body fields still reject unexpected JSON fields. */
export const emptyBodySchema = z.object({}).strict().optional();

export const createHolderSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80),
    user_id: z.uuid().nullable().optional(),
  })
  .strict();

export const updateHolderSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80).optional(),
    user_id: z.uuid().nullable().optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "at least one field is required",
  });

export const listHoldersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(512).optional(),
    locale: z.string().max(16).optional(),
  })
  .strict();

export const categoriesQuerySchema = z
  .object({ locale: z.string().max(16).optional() })
  .strict();

export type ListDocumentsQuery = z.output<typeof listDocumentsQuerySchema>;
export type CreateDocumentBody = z.output<typeof createDocumentSchema>;
export type UpdateDocumentBody = z.output<typeof updateDocumentSchema>;
export type RenewalBody = z.output<typeof renewalSchema>;
export type ArchiveBody = z.output<typeof archiveSchema>;
export type CreateHolderBody = z.output<typeof createHolderSchema>;
export type UpdateHolderBody = z.output<typeof updateHolderSchema>;
export type ListHoldersQuery = z.output<typeof listHoldersQuerySchema>;
