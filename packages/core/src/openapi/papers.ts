import { z } from "zod";
import type { OpenApiOperation } from "./registry";
import { component, overrideComponent } from "./schemas";

/**
 * Papers' published contract (spec 2026-12-14 §10.1). The bodies mirror the
 * module's edge schemas and the views mirror `packages/papers`; the Core
 * cannot import a module package, so the two are kept in step by hand and
 * `check:openapi` fails as soon as a route stops being documented.
 *
 * Every operation is JSON-only: the module has no file routes, no multipart
 * request body and no field mentioning attachments (spec §2.1). The full
 * document number appears only in `GET /papers/{id}/number`.
 */
const isoDate = z.iso.date();
const isoStamp = z.iso.datetime();
const uuid = z.uuid();
const documentState = z.enum(["pending", "in_progress", "renewed"]);
const documentVisibility = z.enum(["household", "private"]);
const expiryStatus = z.enum(["none", "expired", "due_7", "due_30", "due_60", "ok"]);
const bandDays = z.union([z.literal(7), z.literal(30), z.literal(60)]).nullable();
const categoryColor = z.enum([
  "teal",
  "emerald",
  "indigo",
  "violet",
  "amber",
  "rose",
  "sky",
  "slate",
  "graphite",
  "cyan",
]);
const categoryIcon = z.enum([
  "user",
  "id-card",
  "passport",
  "car",
  "heart-pulse",
  "syringe",
  "clipboard-check",
  "shield",
  "file-badge",
  "file-pen",
  "umbrella",
  "home",
  "key",
  "scroll",
  "zap",
  "plane",
  "stamp",
  "stethoscope",
  "file",
  "folder",
]);

export const documentNumberSchema = component(
  "DocumentNumber",
  z.object({ number: z.string() }).strict(),
);

/** The document detail/list/create/edit projection: never the full number or files. */
export const documentSchema = component(
  "Document",
  z
    .object({
      id: uuid,
      holder_id: uuid,
      holder_name: z.string().nullable(),
      category_key: z.string(),
      category_label: z.string(),
      category_color: categoryColor,
      category_icon: categoryIcon,
      group_key: z.string(),
      group_label: z.string(),
      group_color: categoryColor,
      group_icon: categoryIcon,
      subject: z.string().nullable(),
      issuer: z.string().nullable(),
      number_last4: z.string().nullable(),
      issued_on: isoDate.nullable(),
      expires_on: isoDate.nullable(),
      state: documentState,
      visibility: documentVisibility,
      archived_at: isoStamp.nullable(),
      renewed_at: isoStamp.nullable(),
      alerts_enabled: z.boolean(),
      days_left: z.number().int().nullable(),
      expiry_status: expiryStatus,
      band_days: bandDays,
      expiry_label: z.string(),
      band_label: z.string().nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const documentEventLinkSchema = component(
  "DocumentEventLink",
  z
    .object({
      status: z.enum(["offered", "linked", "unsynced", "dismissed", "pending_removal"]),
      synced_expires_on: isoDate.nullable(),
      last_error: z.string().nullable(),
      dismissed_at: isoStamp.nullable(),
      removal_requested_at: isoStamp.nullable(),
    })
    .strict(),
);

export const documentResponseSchema = component(
  "DocumentResponse",
  z
    .object({
      document: documentSchema,
      event_link: documentEventLinkSchema.nullable(),
    })
    .strict(),
);

export const documentListResponseSchema = component(
  "DocumentList",
  z
    .object({
      documents: z.array(documentSchema),
      next_cursor: z.string().nullable(),
    })
    .strict(),
);

const renewalDocumentSchema = component(
  "DocumentRenewalDocument",
  z
    .object({
      id: uuid,
      state: documentState,
      expires_on: isoDate.nullable(),
      renewed_at: isoStamp.nullable(),
      archived_at: isoStamp.nullable(),
    })
    .strict(),
);

export const documentRenewalCycleSchema = component(
  "DocumentRenewalCycle",
  z
    .object({
      id: uuid,
      document_id: uuid,
      expires_before: isoDate.nullable(),
      expires_after: isoDate.nullable(),
      started_on: isoDate,
      finished_on: isoDate.nullable(),
      actor_id: uuid.nullable(),
      created_at: isoStamp,
    })
    .strict(),
);

export const documentRenewalResponseSchema = component(
  "DocumentRenewal",
  z
    .object({
      document: renewalDocumentSchema,
      cycle: documentRenewalCycleSchema,
    })
    .strict(),
);

export const documentArchiveResponseSchema = component(
  "DocumentArchive",
  z
    .object({
      document: z
        .object({
          id: uuid,
          state: documentState,
          expires_on: isoDate.nullable(),
          renewed_at: isoStamp.nullable(),
          archived_at: isoStamp.nullable(),
          archived: z.boolean(),
        })
        .strict(),
    })
    .strict(),
);

export const documentCategoriesResponseSchema = component(
  "DocumentCategories",
  z
    .object({
      locale: z.enum(["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"]),
      groups: z.array(
        z
          .object({
            key: z.string(),
            label: z.string(),
            sort_order: z.number().int(),
            color: categoryColor,
            icon: categoryIcon,
          })
          .strict(),
      ),
      categories: z.array(
        z
          .object({
            key: z.string(),
            group_key: z.string(),
            label: z.string(),
            sort_order: z.number().int(),
            is_fallback: z.boolean(),
            color: categoryColor,
            icon: categoryIcon,
          })
          .strict(),
      ),
    })
    .strict(),
);

export const documentHolderSchema = component(
  "DocumentHolder",
  z
    .object({
      id: uuid,
      display_name: z.string(),
      user_id: uuid.nullable(),
      archived_at: isoStamp.nullable(),
      created_by: uuid.nullable(),
      created_at: isoStamp,
      updated_at: isoStamp,
    })
    .strict(),
);

export const documentHolderListItemSchema = component(
  "DocumentHolderListItem",
  documentHolderSchema.extend({ document_count: z.number().int() }).strict(),
);

export const documentHolderListResponseSchema = component(
  "DocumentHolders",
  z
    .object({
      holders: z.array(documentHolderListItemSchema),
      next_cursor: z.string().nullable(),
    })
    .strict(),
);

export const documentHolderResponseSchema = component(
  "DocumentHolderResponse",
  z.object({ holder: documentHolderSchema }).strict(),
);

const documentCreateRequest = component(
  "DocumentCreate",
  z
    .object({
      holder_id: uuid,
      category_key: z.string().trim().min(1).max(64),
      subject: z.string().trim().max(60).nullable().optional(),
      issuer: z.string().trim().max(80).nullable().optional(),
      number: z.string().max(200).nullable().optional(),
      issued_on: isoDate.nullable().optional(),
      expires_on: isoDate.nullable().optional(),
      visibility: documentVisibility.optional(),
      state: documentState.optional(),
      alerts_enabled: z.boolean().optional(),
    })
    .strict(),
);

const documentUpdateRequest = component(
  "DocumentUpdate",
  z
    .object({
      category_key: z.string().trim().min(1).max(64).optional(),
      subject: z.string().trim().max(60).nullable().optional(),
      issuer: z.string().trim().max(80).nullable().optional(),
      number: z.string().max(200).nullable().optional(),
      issued_on: isoDate.nullable().optional(),
      expires_on: isoDate.nullable().optional(),
      visibility: documentVisibility.optional(),
      state: documentState.optional(),
      alerts_enabled: z.boolean().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
      message: "at least one field is required",
    }),
);
overrideComponent("DocumentUpdate", { minProperties: 1 });

const documentRenewalRequest = component(
  "DocumentRenewalRequest",
  z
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
    }),
);

const documentArchiveRequest = component(
  "DocumentArchiveRequest",
  z.object({ archived: z.boolean() }).strict(),
);

const documentHolderCreateRequest = component(
  "DocumentHolderCreate",
  z
    .object({
      display_name: z.string().trim().min(1).max(80),
      user_id: uuid.nullable().optional(),
    })
    .strict(),
);

const documentHolderUpdateRequest = component(
  "DocumentHolderUpdate",
  z
    .object({
      display_name: z.string().trim().min(1).max(80).optional(),
      user_id: uuid.nullable().optional(),
      archived: z.boolean().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
      message: "at least one field is required",
    }),
);
overrideComponent("DocumentHolderUpdate", { minProperties: 1 });

const listDocumentsQuery = z
  .object({
    holder_id: uuid.optional(),
    category_key: z.string().trim().min(1).max(64).optional(),
    group_key: z.string().trim().min(1).max(64).optional(),
    state: documentState.optional(),
    expiry_status: expiryStatus.optional(),
    sort: z.enum(["expiry", "category"]).optional(),
    include_archived: z.enum(["true", "false"]).optional(),
    q: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(512).optional(),
    locale: z.string().max(16).optional(),
  })
  .strict();

const listHoldersQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(512).optional(),
    locale: z.string().max(16).optional(),
  })
  .strict();

const categoriesQuery = z.object({ locale: z.string().max(16).optional() }).strict();

export const PAPERS_OPERATIONS: readonly OpenApiOperation[] = [
  {
    method: "get",
    path: "/papers",
    summary:
      "Visible documents filtered by holder, category, group, state, expiry band and text, ordered by expiry or category with an opaque cursor. Includes category/group labels, colours and icons. Never returns the full number or files.",
    scopes: ["papers:read"],
    query: listDocumentsQuery,
    response: documentListResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/papers",
    summary:
      "Create a document with a mandatory category and an optional expiry and alerts switch; honours an optional Idempotency-Key. JSON only: no multipart or file bytes.",
    scopes: ["papers:read_write"],
    request: documentCreateRequest,
    response: documentResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "get",
    path: "/papers/{id}",
    summary:
      "One visible document without the full number, its category/group labels, colours and icons, expiry projection, alerts switch and event link state (null when the dates module is unavailable).",
    scopes: ["papers:read"],
    response: documentResponseSchema,
    auth: "session",
  },
  {
    method: "patch",
    path: "/papers/{id}",
    summary:
      "Edit a document, including category, expiry and alerts switch (on requires an expiry and available events; off calls remove first); honours an optional Idempotency-Key. JSON only.",
    scopes: ["papers:read_write"],
    request: documentUpdateRequest,
    response: documentResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/papers/{id}",
    summary:
      "Delete a document; removes its linked event first and keeps a pending removal when the bridge is unavailable. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    auth: "session",
    status: 204,
  },
  {
    method: "get",
    path: "/papers/{id}/number",
    summary: "Reveal the full document number (no-store; 60 reveals per user per hour).",
    scopes: ["papers:read"],
    response: documentNumberSchema,
    auth: "session",
    responses: {
      "404": {
        description:
          "Unknown document, another user's private document or a number already purged.",
      },
      "429": { description: "More than 60 reveals in one hour for this user." },
    },
  },
  {
    method: "post",
    path: "/papers/{id}/renewal",
    summary:
      "Start, finish or cancel a renewal cycle; finish requires a later expires_on and refuses an expiry that does not advance. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    request: documentRenewalRequest,
    response: documentRenewalResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/papers/{id}/archive",
    summary:
      "Archive or unarchive a document without changing its renewal state. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    request: documentArchiveRequest,
    response: documentArchiveResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/papers/{id}/event",
    summary:
      "Turn alerts on and link or regenerate the event; requires an expiry and an available dates module (503 event_link_unavailable otherwise). Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    response: documentResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/papers/{id}/event",
    summary:
      "Turn alerts off and unlink the event; a failed remove keeps the link and switch and answers 409 event_link_sync_failed. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    response: documentResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/papers/categories",
    summary:
      "Closed category catalogue (10 groups and 38 categories) with labels translated to the request locale and each group/category colour and icon.",
    scopes: ["papers:read"],
    query: categoriesQuery,
    response: documentCategoriesResponseSchema,
    auth: "session",
  },
  {
    method: "get",
    path: "/papers/holders",
    summary:
      "Holders with their visible document count, active first and ordered by name, with an opaque cursor.",
    scopes: ["papers:read"],
    query: listHoldersQuery,
    response: documentHolderListResponseSchema,
    auth: "session",
  },
  {
    method: "post",
    path: "/papers/holders",
    summary:
      "Create a holder; an active name is unique and a duplicate is a 409 conflict. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    request: documentHolderCreateRequest,
    response: documentHolderResponseSchema,
    auth: "session",
    status: 201,
  },
  {
    method: "patch",
    path: "/papers/holders/{id}",
    summary:
      "Rename a holder, link or unlink its user or archive it; a private document keeps its holder linked to a user. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    request: documentHolderUpdateRequest,
    response: documentHolderResponseSchema,
    auth: "session",
  },
  {
    method: "delete",
    path: "/papers/holders/{id}",
    summary:
      "Delete an empty holder; a holder with documents is refused with 409 holder_has_documents. Honours an optional Idempotency-Key.",
    scopes: ["papers:read_write"],
    auth: "session",
    status: 204,
  },
];
