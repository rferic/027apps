import { z } from "zod";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import { localizedCatalogue } from "@027apps/documents/catalogue.js";
import { DocumentsDomainError } from "@027apps/documents/errors.js";
import {
  createHolder,
  deleteHolder,
  listHolders,
  updateHolder,
  type CreateHolderInput,
  type DocumentHolder,
  type DocumentHolderListItem,
  type UpdateHolderInput,
} from "@027apps/documents/holders.js";
import { listDocuments } from "@027apps/documents/list.js";
import {
  applyRenewalAction,
  archiveDocument,
  createDocument,
  deleteDocument,
  disableDocumentAlerts,
  enableDocumentAlerts,
  getDocumentDetail,
  instanceToday,
  listDocumentSummaries,
  updateDocument,
  type ArchiveDocumentResult,
  type CreateDocumentInput,
  type DeleteDocumentResult,
  type DocumentDetailResult,
  type DocumentEventLinkView,
  type DocumentSummary,
  type DocumentWriteResult,
  type DocumentsDeps,
  type RenewalActionInput,
  type RenewalActionResult,
  type UpdateDocumentInput,
} from "@027apps/documents/service.js";
import {
  presentDocument,
  presentProjectedDocument,
  type DocumentView,
} from "@027apps/documents/views.js";
import type {
  ListDocumentsQuery,
  ListHoldersQuery,
  UpdateDocumentBody,
  UpdateHolderBody,
} from "@/lib/document-schemas";
import type { Locale } from "@027apps/i18n/types.js";

/**
 * The Documents use cases, once. Every REST route under
 * `apps/admin/src/app/api/v1/documents/**` calls these functions; the module
 * service owns visibility, the renewal machine, the number projection and the
 * optional event bridge. Writes are idempotent through the Core
 * `withIdempotency` contract over `public.api_idempotency` when the client
 * sends an `Idempotency-Key`.
 */
export interface DocumentsCaseDeps {
  documents: DocumentsDeps;
  /** Defaults to the Core Postgres adapter over `public.api_idempotency`. */
  idempotencyStore?: IdempotencyStore;
}

function runIdempotent<T>(args: {
  deps: DocumentsCaseDeps;
  userId: string;
  key: string | null | undefined;
  endpoint: string;
  payload: unknown;
  run: () => Promise<T>;
}): Promise<T> {
  const parsed = parseIdempotencyKey(args.key);
  if (!parsed) return args.run();
  const store =
    args.deps.idempotencyStore ?? createPostgresIdempotencyStore(args.deps.documents.db);
  return withIdempotency(
    store,
    { callerKind: "delegated", callerId: args.userId, endpoint: args.endpoint, key: parsed },
    args.payload,
    args.run,
  );
}

function forbiddenCursor(): DocumentsDomainError {
  return new DocumentsDomainError("validation_failed", "invalid cursor");
}

function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function parseCursor(raw: string): unknown {
  try {
    return JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw forbiddenCursor();
  }
}

function decodeCursor<T>(raw: string, schema: z.ZodType<T>): T {
  const result = schema.safeParse(parseCursor(raw));
  if (!result.success) throw forbiddenCursor();
  return result.data;
}

/** Index of the first item strictly after the cursor, or 0 without a cursor. */
function pageStart<T, K>(input: {
  items: readonly T[];
  rawCursor: string | undefined;
  decode: (raw: string) => K;
  keyOf: (item: T) => K;
  compare: (left: K, right: K) => number;
}): number {
  if (!input.rawCursor) return 0;
  const cursor = input.decode(input.rawCursor);
  const index = input.items.findIndex((item) => input.compare(input.keyOf(item), cursor) > 0);
  return index === -1 ? input.items.length : index;
}

function nextCursorOf<T, K>(
  items: readonly T[],
  start: number,
  limit: number,
  keyOf: (item: T) => K,
): string | null {
  const last = items[start + limit - 1];
  if (start + limit >= items.length || !last) return null;
  return encodeCursor(keyOf(last));
}

const documentCursorSchema = z
  .object({
    s: z.enum(["expiry", "category"]),
    g: z.number().int().min(0),
    c: z.number().int().min(0),
    e: z.iso.date().nullable(),
    id: z.uuid(),
  })
  .strict();

type DocumentCursor = z.output<typeof documentCursorSchema>;

interface ProjectedDocument {
  document: DocumentSummary;
  category: { sort_order: number };
  group: { sort_order: number };
}

function documentKey(
  item: ProjectedDocument,
  sort: "expiry" | "category",
): DocumentCursor {
  return {
    s: sort,
    g: item.group.sort_order,
    c: item.category.sort_order,
    e: item.document.expires_on,
    id: item.document.id,
  };
}

function compareDocumentKeys(left: DocumentCursor, right: DocumentCursor): number {
  if (left.s === "category" && right.s === "category") {
    if (left.g !== right.g) return left.g - right.g;
    if (left.c !== right.c) return left.c - right.c;
  }
  if (left.e !== right.e) {
    if (left.e === null) return 1;
    if (right.e === null) return -1;
    return left.e < right.e ? -1 : 1;
  }
  return left.id.localeCompare(right.id);
}

/**
 * `GET /documents`: visible summaries filtered, ordered and projected through
 * `listDocuments`, with an opaque cursor. Only `number_last4` is present; the
 * query never selects the full number and no field mentions files.
 */
export async function listDocumentsCase(
  deps: DocumentsCaseDeps,
  args: { userId: string; query: ListDocumentsQuery; locale: string },
): Promise<{ documents: DocumentView[]; next_cursor: string | null }> {
  const summaries = await listDocumentSummaries(deps.documents, args.userId);
  const visible = args.query.holder_id
    ? summaries.filter((row) => row.holder_id === args.query.holder_id)
    : summaries;
  const today = await instanceToday(deps.documents, deps.documents.db);
  const sort = args.query.sort ?? "expiry";
  const projected = listDocuments(visible, {
    today,
    locale: args.locale,
    category_key: args.query.category_key ?? null,
    group_key: args.query.group_key ?? null,
    state: args.query.state ?? null,
    expiry_status: args.query.expiry_status ?? null,
    q: args.query.q ?? null,
    include_archived: args.query.include_archived === "true",
    sort,
  });

  const limit = args.query.limit ?? 50;
  const start = pageStart({
    items: projected,
    rawCursor: args.query.cursor,
    decode: (raw) => {
      const cursor = decodeCursor(raw, documentCursorSchema);
      if (cursor.s !== sort) {
        throw new DocumentsDomainError("validation_failed", "cursor does not match the sort");
      }
      return cursor;
    },
    keyOf: (item) => documentKey(item, sort),
    compare: compareDocumentKeys,
  });
  const page = projected.slice(start, start + limit);
  return {
    documents: page.map(presentProjectedDocument),
    next_cursor: nextCursorOf(projected, start, limit, (item) => documentKey(item, sort)),
  };
}

/** `GET /documents/{id}`: detail without the full number, with the link view or null. */
export async function getDocumentCase(
  deps: DocumentsCaseDeps,
  args: { userId: string; documentId: string; locale: string },
): Promise<{ document: DocumentView; event_link: DocumentEventLinkView | null }> {
  const result: DocumentDetailResult = await getDocumentDetail(
    deps.documents,
    args.userId,
    args.documentId,
  );
  const today = await instanceToday(deps.documents, deps.documents.db);
  return {
    document: presentDocument(result.document, { locale: args.locale, today }),
    event_link: result.event_link,
  };
}

/** `POST /documents`: creates the document and reports the event link or null. */
export async function createDocumentCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    body: CreateDocumentInput;
    locale: string;
    idempotencyKey?: string | null;
  },
): Promise<{ document: DocumentView; event_link: DocumentEventLinkView | null }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: "documents/create",
    payload: args.body,
    run: async () => {
      const result: DocumentWriteResult = await createDocument(deps.documents, args.userId, {
        ...args.body,
        locale: args.locale,
      });
      const today = await instanceToday(deps.documents, deps.documents.db);
      return {
        document: presentDocument(result.document, { locale: args.locale, today }),
        event_link: result.event_link,
      };
    },
  });
}

/** `PATCH /documents/{id}`: edits the document and its alerts switch. */
export async function updateDocumentCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    documentId: string;
    body: UpdateDocumentBody;
    locale: string;
    idempotencyKey?: string | null;
  },
): Promise<{ document: DocumentView; event_link: DocumentEventLinkView | null }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `documents/update/${args.documentId}`,
    payload: { document_id: args.documentId, ...args.body },
    run: async () => {
      const input: UpdateDocumentInput = { ...args.body, locale: args.locale };
      const result: DocumentWriteResult = await updateDocument(
        deps.documents,
        args.userId,
        args.documentId,
        input,
      );
      const today = await instanceToday(deps.documents, deps.documents.db);
      return {
        document: presentDocument(result.document, { locale: args.locale, today }),
        event_link: result.event_link,
      };
    },
  });
}

/** `DELETE /documents/{id}`: removes the link before deleting the document. */
export async function deleteDocumentCase(
  deps: DocumentsCaseDeps,
  args: { userId: string; documentId: string; idempotencyKey?: string | null },
): Promise<DeleteDocumentResult> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `documents/delete/${args.documentId}`,
    payload: { document_id: args.documentId },
    run: () => deleteDocument(deps.documents, args.userId, args.documentId),
  });
}

/** `POST /documents/{id}/renewal`: start, finish or cancel a renewal cycle. */
export async function renewalCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    documentId: string;
    body: RenewalActionInput;
    idempotencyKey?: string | null;
  },
): Promise<RenewalActionResult> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `documents/renewal/${args.documentId}`,
    payload: { document_id: args.documentId, ...args.body },
    run: () => applyRenewalAction(deps.documents, args.userId, args.documentId, args.body),
  });
}

/** `POST /documents/{id}/archive`: archive or unarchive without touching `state`. */
export async function archiveCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    documentId: string;
    archived: boolean;
    idempotencyKey?: string | null;
  },
): Promise<{ document: ArchiveDocumentResult }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `documents/archive/${args.documentId}`,
    payload: { document_id: args.documentId, archived: args.archived },
    run: async () => ({
      document: await archiveDocument(
        deps.documents,
        args.userId,
        args.documentId,
        args.archived,
      ),
    }),
  });
}

/** `POST /documents/{id}/event`: turns alerts on and links (or regenerates) the event. */
export async function enableEventCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    documentId: string;
    locale: string;
    idempotencyKey?: string | null;
  },
): Promise<{ document: DocumentView; event_link: DocumentEventLinkView | null }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `documents/event/enable/${args.documentId}`,
    payload: { document_id: args.documentId },
    run: async () => {
      const result = await enableDocumentAlerts(deps.documents, args.userId, args.documentId, {
        locale: args.locale,
      });
      const today = await instanceToday(deps.documents, deps.documents.db);
      return {
        document: presentDocument(result.document, { locale: args.locale, today }),
        event_link: result.event_link,
      };
    },
  });
}

/** `DELETE /documents/{id}/event`: turns alerts off and unlinks the event. */
export async function disableEventCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    documentId: string;
    locale: string;
    idempotencyKey?: string | null;
  },
): Promise<{ document: DocumentView; event_link: DocumentEventLinkView | null }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `documents/event/disable/${args.documentId}`,
    payload: { document_id: args.documentId },
    run: async () => {
      const result = await disableDocumentAlerts(deps.documents, args.userId, args.documentId);
      const today = await instanceToday(deps.documents, deps.documents.db);
      return {
        document: presentDocument(result.document, { locale: args.locale, today }),
        event_link: result.event_link,
      };
    },
  });
}

/** `GET /documents/categories`: the closed catalogue translated to the request locale. */
export function listCategoriesCase(locale: string): ReturnType<typeof localizedCatalogue> {
  return localizedCatalogue(locale);
}

const holderCursorSchema = z
  .object({
    a: z.boolean(),
    n: z.string().max(80),
    id: z.uuid(),
  })
  .strict();

type HolderCursor = z.output<typeof holderCursorSchema>;

function holderKey(holder: DocumentHolderListItem): HolderCursor {
  return {
    a: holder.archived_at !== null,
    n: holder.display_name.trim().toLowerCase(),
    id: holder.id,
  };
}

function compareHolderKeys(left: HolderCursor, right: HolderCursor): number {
  if (left.a !== right.a) return left.a ? 1 : -1;
  const byName = left.n.localeCompare(right.n);
  if (byName !== 0) return byName;
  return left.id.localeCompare(right.id);
}

/** `GET /holders`: holders with the visible document count and a cursor. */
export async function listHoldersCase(
  deps: DocumentsCaseDeps,
  args: { userId: string; query: ListHoldersQuery },
): Promise<{ holders: DocumentHolderListItem[]; next_cursor: string | null }> {
  const all = await listHolders(deps.documents, args.userId);
  const limit = args.query.limit ?? 50;
  let start = 0;
  if (args.query.cursor) {
    const cursor = decodeCursor(args.query.cursor, holderCursorSchema);
    const index = all.findIndex((holder) => compareHolderKeys(holderKey(holder), cursor) > 0);
    start = index === -1 ? all.length : index;
  }
  const page = all.slice(start, start + limit);
  const last = page[page.length - 1];
  return {
    holders: page,
    next_cursor: start + limit < all.length && last ? encodeCursor(holderKey(last)) : null,
  };
}

/** `POST /holders`: creates a holder. */
export async function createHolderCase(
  deps: DocumentsCaseDeps,
  args: { userId: string; body: CreateHolderInput; idempotencyKey?: string | null },
): Promise<{ holder: DocumentHolder }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: "holders/create",
    payload: args.body,
    run: async () => ({
      holder: await createHolder(deps.documents, args.userId, args.body),
    }),
  });
}

/** `PATCH /holders/{id}`: rename, link/unlink user or archive. */
export async function updateHolderCase(
  deps: DocumentsCaseDeps,
  args: {
    userId: string;
    holderId: string;
    body: UpdateHolderBody;
    idempotencyKey?: string | null;
  },
): Promise<{ holder: DocumentHolder }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `holders/update/${args.holderId}`,
    payload: { holder_id: args.holderId, ...args.body },
    run: async () => {
      const input: UpdateHolderInput = args.body;
      return {
        holder: await updateHolder(deps.documents, args.userId, args.holderId, input),
      };
    },
  });
}

/** `DELETE /holders/{id}`: deletes an empty holder; with documents it is refused. */
export async function deleteHolderCase(
  deps: DocumentsCaseDeps,
  args: { userId: string; holderId: string; idempotencyKey?: string | null },
): Promise<{ id: string; deleted: true }> {
  return runIdempotent({
    deps,
    userId: args.userId,
    key: args.idempotencyKey,
    endpoint: `holders/delete/${args.holderId}`,
    payload: { holder_id: args.holderId },
    run: () => deleteHolder(deps.documents, args.userId, args.holderId),
  });
}

/** Locale type alias kept close to the cases so routes pass one resolved value. */
export type DocumentsLocale = Locale;
