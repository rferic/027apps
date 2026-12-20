import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { DocumentsDomainError } from "./errors";
import { normalizeDocumentNumber, numberLast4 } from "./numbers";
import {
  assertExpiryAdvances,
  localDate,
  nextRenewalState,
  type DocumentState,
  type RenewalAction,
} from "./renewals";

/**
 * Documents renewal use cases (spec 2026-12-14 §5, task 04).
 *
 * The service uses the module schema with the service-role connection after
 * the API gate has checked module, grant, scope and visibility. Transitions
 * lock the document row and update with `WHERE state = <expected>` so two tabs
 * cannot overwrite each other. A renewal never deletes a cycle: it closes the
 * open `document_renewals` row and preserves every earlier one.
 */
export interface DocumentsDeps {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  /** Injected clock for deterministic tests and cycle dates. */
  now?: () => Date;
  /** Overrides `localization.timezone` (tests); defaults to the instance setting then UTC. */
  timezone?: string;
}

export interface RenewalDocumentView {
  id: string;
  state: DocumentState;
  expires_on: string | null;
  renewed_at: string | null;
  archived_at: string | null;
}

export interface DocumentRenewalCycle {
  id: string;
  document_id: string;
  expires_before: string | null;
  expires_after: string | null;
  started_on: string;
  finished_on: string | null;
  actor_id: string | null;
  created_at: string;
}

export interface RenewalActionResult {
  document: RenewalDocumentView;
  cycle: DocumentRenewalCycle;
}

export interface ArchiveDocumentResult extends RenewalDocumentView {
  archived: boolean;
}

export interface RenewalActionInput {
  action: RenewalAction;
  expires_on?: string;
  expiresOn?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DOCUMENT_RETURNING = `id, state,
  to_char(expires_on, 'YYYY-MM-DD') as expires_on,
  renewed_at, archived_at`;

const CYCLE_RETURNING = `id, document_id,
  to_char(expires_before, 'YYYY-MM-DD') as expires_before,
  to_char(expires_after, 'YYYY-MM-DD') as expires_after,
  to_char(started_on, 'YYYY-MM-DD') as started_on,
  to_char(finished_on, 'YYYY-MM-DD') as finished_on,
  actor_id, created_at`;

function requireUuid(value: string, field: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DocumentsDomainError("validation_failed", `invalid ${field}`);
  }
  return value;
}

function requireActor(actorId: string | null): string | null {
  return actorId === null || actorId === undefined ? null : requireUuid(actorId, "actor id");
}

function nowOf(deps: DocumentsDeps): Date {
  return deps.now?.() ?? new Date();
}

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function toDocument(row: Record<string, unknown>): RenewalDocumentView {
  return {
    id: String(row.id),
    state: String(row.state) as DocumentState,
    expires_on: nullableText(row.expires_on),
    renewed_at: toIso(row.renewed_at),
    archived_at: toIso(row.archived_at),
  };
}

function toCycle(row: Record<string, unknown>): DocumentRenewalCycle {
  return {
    id: String(row.id),
    document_id: String(row.document_id),
    expires_before: nullableText(row.expires_before),
    expires_after: nullableText(row.expires_after),
    started_on: String(row.started_on),
    finished_on: nullableText(row.finished_on),
    actor_id: nullableText(row.actor_id),
    created_at: toIso(row.created_at) ?? "",
  };
}

function run<T>(deps: DocumentsDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

/** Day used for `started_on`/`finished_on`: `localization.timezone`, default UTC. */
async function instanceToday(deps: DocumentsDeps, db: QueryClient): Promise<string> {
  const now = nowOf(deps);
  if (deps.timezone) return localDate(now, deps.timezone);
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "localization.timezone",
  ]);
  const value = rows[0]?.value;
  if (typeof value !== "string" || value.length === 0) return localDate(now, "UTC");
  try {
    return localDate(now, value);
  } catch {
    return localDate(now, "UTC");
  }
}

interface LockedDocument {
  id: string;
  state: DocumentState;
  expires_on: string | null;
  archived: boolean;
}

async function lockDocument(db: QueryClient, documentId: string): Promise<LockedDocument> {
  const { rows } = await db.query(
    `select id, state,
            to_char(expires_on, 'YYYY-MM-DD') as expires_on,
            archived_at
       from module_documents.documents
      where id = $1
      for update`,
    [documentId],
  );
  const row = rows[0];
  if (!row) throw new DocumentsDomainError("not_found", "Document not found");
  return {
    id: String(row.id),
    state: String(row.state) as DocumentState,
    expires_on: nullableText(row.expires_on),
    archived: row.archived_at !== null && row.archived_at !== undefined,
  };
}

function rejectTransition(documentId: string, state: DocumentState, action: RenewalAction): never {
  throw new DocumentsDomainError(
    "invalid_renewal_transition",
    `document ${documentId} changed state while applying ${action} from ${state}`,
    { state, action },
  );
}

async function insertClosedCycle(
  db: QueryClient,
  documentId: string,
  expiresBefore: string | null,
  today: string,
  actorId: string | null,
): Promise<DocumentRenewalCycle> {
  const { rows } = await db.query(
    `insert into module_documents.document_renewals
       (document_id, expires_before, started_on, finished_on, actor_id)
     values ($1, $2::date, $3::date, $3::date, $4::uuid)
     returning ${CYCLE_RETURNING}`,
    [documentId, expiresBefore, today, actorId],
  );
  return toCycle(rows[0]!);
}

async function startRenewalTx(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string | null,
  documentId: string,
): Promise<RenewalActionResult> {
  const document = await lockDocument(db, documentId);
  if (document.archived) {
    throw new DocumentsDomainError("document_archived", "an archived document cannot be renewed");
  }
  const transition = nextRenewalState(document.state, "start");
  if (document.expires_on === null) {
    throw new DocumentsDomainError(
      "invalid_renewal_transition",
      "a document without an expiry date stays pending",
      { from: document.state, action: "start" },
    );
  }
  const now = nowOf(deps);
  const today = await instanceToday(deps, db);
  const updated = await db.query(
    `update module_documents.documents
        set state = $3, updated_by = $4, updated_at = $5::timestamptz
      where id = $1 and state = $2
      returning ${DOCUMENT_RETURNING}`,
    [documentId, transition.from, transition.to, actorId, now.toISOString()],
  );
  if (!updated.rows[0]) rejectTransition(documentId, document.state, transition.action);
  const cycle = await db.query(
    `insert into module_documents.document_renewals
       (document_id, expires_before, started_on, actor_id)
     values ($1, $2::date, $3::date, $4::uuid)
     returning ${CYCLE_RETURNING}`,
    [documentId, document.expires_on, today, actorId],
  );
  return { document: toDocument(updated.rows[0]!), cycle: toCycle(cycle.rows[0]!) };
}

async function cancelRenewalTx(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string | null,
  documentId: string,
): Promise<RenewalActionResult> {
  const document = await lockDocument(db, documentId);
  if (document.archived) {
    throw new DocumentsDomainError("document_archived", "an archived document cannot be renewed");
  }
  const transition = nextRenewalState(document.state, "cancel");
  const now = nowOf(deps);
  const today = await instanceToday(deps, db);
  const updated = await db.query(
    `update module_documents.documents
        set state = $3, updated_by = $4, updated_at = $5::timestamptz
      where id = $1 and state = $2
      returning ${DOCUMENT_RETURNING}`,
    [documentId, transition.from, transition.to, actorId, now.toISOString()],
  );
  if (!updated.rows[0]) rejectTransition(documentId, document.state, transition.action);
  const closed = await db.query(
    `update module_documents.document_renewals
        set finished_on = $2::date
      where document_id = $1 and finished_on is null
      returning ${CYCLE_RETURNING}`,
    [documentId, today],
  );
  const cycle = closed.rows[0]
    ? toCycle(closed.rows[0])
    : await insertClosedCycle(db, documentId, document.expires_on, today, actorId);
  return { document: toDocument(updated.rows[0]!), cycle };
}

async function finishRenewalTx(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string | null,
  documentId: string,
  expiresOn: string | undefined,
): Promise<RenewalActionResult> {
  const document = await lockDocument(db, documentId);
  if (document.archived) {
    throw new DocumentsDomainError("document_archived", "an archived document cannot be renewed");
  }
  const transition = nextRenewalState(document.state, "finish");
  if (typeof expiresOn !== "string" || expiresOn.length === 0) {
    throw new DocumentsDomainError("validation_failed", "expires_on is required to finish a renewal");
  }
  assertExpiryAdvances(document.expires_on, expiresOn);
  const now = nowOf(deps);
  const today = await instanceToday(deps, db);
  const updated = await db.query(
    `update module_documents.documents
        set state = $3,
            expires_on = $6::date,
            renewed_at = $5::timestamptz,
            updated_by = $4,
            updated_at = $5::timestamptz
      where id = $1 and state = $2
      returning ${DOCUMENT_RETURNING}`,
    [documentId, transition.from, transition.to, actorId, now.toISOString(), expiresOn],
  );
  if (!updated.rows[0]) rejectTransition(documentId, document.state, transition.action);
  const closed = await db.query(
    `update module_documents.document_renewals
        set expires_before = $2::date,
            expires_after = $3::date,
            finished_on = $4::date
      where document_id = $1 and finished_on is null
      returning ${CYCLE_RETURNING}`,
    [documentId, document.expires_on, expiresOn, today],
  );
  let cycle: DocumentRenewalCycle;
  if (closed.rows[0]) {
    cycle = toCycle(closed.rows[0]);
  } else {
    const { rows } = await db.query(
      `insert into module_documents.document_renewals
         (document_id, expires_before, expires_after, started_on, finished_on, actor_id)
       values ($1, $2::date, $3::date, $4::date, $4::date, $5::uuid)
       returning ${CYCLE_RETURNING}`,
      [documentId, document.expires_on, expiresOn, today, actorId],
    );
    cycle = toCycle(rows[0]!);
  }
  return { document: toDocument(updated.rows[0]!), cycle };
}

/** Opens a renewal cycle: `pending`/`renewed` -> `in_progress`. */
export async function startRenewal(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<RenewalActionResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  return run(deps, (db) => startRenewalTx(deps, db, actor, id));
}

/** Closes the open cycle without a new expiry: `in_progress` -> `pending`. */
export async function cancelRenewal(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<RenewalActionResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  return run(deps, (db) => cancelRenewalTx(deps, db, actor, id));
}

/** Closes the open cycle with a later expiry: `in_progress` -> `renewed`. */
export async function finishRenewal(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
  expiresOn: string,
): Promise<RenewalActionResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  return run(deps, (db) => finishRenewalTx(deps, db, actor, id, expiresOn));
}

/** One entry point for `POST /documents/{id}/renewal`: start, finish or cancel. */
export async function applyRenewalAction(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
  input: RenewalActionInput,
): Promise<RenewalActionResult> {
  if (!input || (input.action !== "start" && input.action !== "finish" && input.action !== "cancel")) {
    throw new DocumentsDomainError("validation_failed", "action must be start, finish or cancel");
  }
  if (input.action === "start") return startRenewal(deps, actorId, documentId);
  if (input.action === "cancel") return cancelRenewal(deps, actorId, documentId);
  return finishRenewal(deps, actorId, documentId, input.expiresOn ?? input.expires_on ?? "");
}

/** Archive or unarchive without touching `state`. Re-archiving keeps the original stamp. */
export async function archiveDocument(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
  archived: boolean,
): Promise<ArchiveDocumentResult> {
  if (typeof archived !== "boolean") {
    throw new DocumentsDomainError("validation_failed", "archived must be a boolean");
  }
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const now = nowOf(deps).toISOString();
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `update module_documents.documents
          set archived_at = case
                when $2::boolean then coalesce(archived_at, $3::timestamptz)
                else null
              end,
              updated_by = $4,
              updated_at = $3::timestamptz
        where id = $1
        returning ${DOCUMENT_RETURNING}`,
      [id, archived, now, actor],
    );
    if (!rows[0]) throw new DocumentsDomainError("not_found", "Document not found");
    const document = toDocument(rows[0]);
    return { ...document, archived: document.archived_at !== null };
  });
}

/** Every cycle of a document, newest first; renewals never delete earlier ones. */
export async function listRenewalHistory(
  deps: DocumentsDeps,
  documentId: string,
): Promise<DocumentRenewalCycle[]> {
  const id = requireUuid(documentId, "document id");
  const { rows } = await deps.db.query(
    `select ${CYCLE_RETURNING}
       from module_documents.document_renewals
      where document_id = $1
      order by started_on desc, created_at desc, id desc`,
    [id],
  );
  return rows.map(toCycle);
}

// --- Document numbers (spec 2026-12-14 §4.2, §8.1, §10.1) ------------------

export type DocumentVisibility = "household" | "private";

/**
 * The projection every listing and detail read returns. It selects only
 * `documents` columns and `number_last4`: the query never touches
 * `document_numbers`, so a listing cannot leak the full number even by
 * accident.
 */
export interface DocumentSummary {
  id: string;
  holder_id: string;
  category_key: string;
  subject: string | null;
  issuer: string | null;
  number_last4: string | null;
  issued_on: string | null;
  expires_on: string | null;
  state: DocumentState;
  visibility: DocumentVisibility;
  archived_at: string | null;
  renewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentNumberWriteResult {
  id: string;
  number_last4: string | null;
}

export interface RevealedDocumentNumber {
  number: string;
}

const DOCUMENT_SUMMARY_SELECT = `d.id, d.holder_id, d.category_key, d.subject, d.issuer,
  d.number_last4,
  to_char(d.issued_on, 'YYYY-MM-DD') as issued_on,
  to_char(d.expires_on, 'YYYY-MM-DD') as expires_on,
  d.state, d.visibility, d.archived_at, d.renewed_at, d.created_at, d.updated_at`;

function toSummary(row: Record<string, unknown>): DocumentSummary {
  return {
    id: String(row.id),
    holder_id: String(row.holder_id),
    category_key: String(row.category_key),
    subject: nullableText(row.subject),
    issuer: nullableText(row.issuer),
    number_last4: nullableText(row.number_last4),
    issued_on: nullableText(row.issued_on),
    expires_on: nullableText(row.expires_on),
    state: String(row.state) as DocumentState,
    visibility: String(row.visibility) as DocumentVisibility,
    archived_at: toIso(row.archived_at),
    renewed_at: toIso(row.renewed_at),
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

/** Household documents are shared; private ones belong to the holder's user. */
function isVisibleTo(visibility: string, holderUserId: string | null, actorId: string | null): boolean {
  return visibility === "household" || (actorId !== null && holderUserId === actorId);
}

interface VisibleDocument {
  id: string;
  visibility: DocumentVisibility;
  holderUserId: string | null;
}

async function lockVisibleDocument(
  db: QueryClient,
  documentId: string,
  actorId: string | null,
): Promise<VisibleDocument> {
  const { rows } = await db.query(
    `select d.id, d.visibility, h.user_id as holder_user_id
       from module_documents.documents d
       join module_documents.holders h on h.id = d.holder_id
      where d.id = $1
      for update of d`,
    [documentId],
  );
  const row = rows[0];
  if (!row) throw new DocumentsDomainError("not_found", "Document not found");
  const visibility = String(row.visibility);
  const holderUserId = nullableText(row.holder_user_id);
  if (!isVisibleTo(visibility, holderUserId, actorId)) {
    throw new DocumentsDomainError("not_found", "Document not found");
  }
  return { id: String(row.id), visibility: visibility as DocumentVisibility, holderUserId };
}

/** Visible documents without the full number: only `number_last4`. */
export async function listDocumentSummaries(
  deps: DocumentsDeps,
  actorId: string | null,
): Promise<DocumentSummary[]> {
  const actor = requireActor(actorId);
  const { rows } = await deps.db.query(
    `select ${DOCUMENT_SUMMARY_SELECT}
       from module_documents.documents d
       join module_documents.holders h on h.id = d.holder_id
      where d.visibility = 'household' or h.user_id = $1
      order by d.created_at desc, d.id desc`,
    [actor],
  );
  return rows.map(toSummary);
}

/** One visible document without the full number, or a uniform 404. */
export async function getDocumentSummary(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<DocumentSummary> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const { rows } = await deps.db.query(
    `select ${DOCUMENT_SUMMARY_SELECT}
       from module_documents.documents d
       join module_documents.holders h on h.id = d.holder_id
      where d.id = $1
        and (d.visibility = 'household' or h.user_id = $2)`,
    [id, actor],
  );
  const row = rows[0];
  if (!row) throw new DocumentsDomainError("not_found", "Document not found");
  return toSummary(row);
}

/**
 * Stores or clears the full number in `document_numbers` and mirrors its last
 * four characters in `documents.number_last4`. The last four characters are
 * computed from the normalized value on write, never read back from the full
 * number.
 */
export async function saveDocumentNumber(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
  number: string | null,
): Promise<DocumentNumberWriteResult> {
  const normalized = normalizeDocumentNumber(number);
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const now = nowOf(deps).toISOString();
  return run(deps, async (db) => {
    await lockVisibleDocument(db, id, actor);
    const last4 = normalized === null ? null : numberLast4(normalized);
    await db.query(
      `update module_documents.documents
          set number_last4 = $2, updated_by = $3, updated_at = $4::timestamptz
        where id = $1`,
      [id, last4, actor, now],
    );
    if (normalized === null) {
      await db.query("delete from module_documents.document_numbers where document_id = $1", [id]);
    } else {
      await db.query(
        `insert into module_documents.document_numbers
           (document_id, number, created_at, updated_at)
         values ($1, $2, $3::timestamptz, $3::timestamptz)
         on conflict (document_id) do update
           set number = excluded.number, updated_at = excluded.updated_at`,
        [id, normalized, now],
      );
    }
    return { id, number_last4: last4 };
  });
}

/**
 * The only query that reads the full number. Visibility is checked before the
 * value is returned; a missing document, another user's private document and a
 * purged number all answer the same `not_found`.
 */
export async function revealDocumentNumber(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<RevealedDocumentNumber> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const { rows } = await deps.db.query(
    `select dn.number
       from module_documents.documents d
       join module_documents.holders h on h.id = d.holder_id
       left join module_documents.document_numbers dn on dn.document_id = d.id
      where d.id = $1
        and (d.visibility = 'household' or h.user_id = $2)`,
    [id, actor],
  );
  const number = rows[0] ? nullableText(rows[0].number) : null;
  if (number === null || number.length === 0) {
    throw new DocumentsDomainError("not_found", "Document not found");
  }
  return { number };
}
