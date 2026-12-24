import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { Caller } from "@027apps/core/api/types.js";
import {
  EventLinkError,
  resolveEventLinkPort as defaultResolveEventLinkPort,
  type EventLinkInput,
  type EventLinkPort,
  type EventLinkSource,
} from "@027apps/core/api/event-links.js";
import {
  DEFAULT_ALERT_DAYS,
  normalizeAlertDays,
  readAlertDays,
  sameAlertDays,
} from "./alert-days";
import { requireCategory } from "./catalogue";
import { DocumentsDomainError } from "./errors";
import {
  RECONCILE_PER_PAGE,
  documentEventInput,
  documentEventSource,
  type DocumentEventDocument,
} from "./event-bridge";
import { normalizeDocumentNumber, numberLast4 } from "./numbers";
import {
  assertExpiryAdvances,
  isCalendarDate,
  localDate,
  nextRenewalState,
  type DocumentState,
  type RenewalAction,
} from "./renewals";

/**
 * Documents renewal use cases (spec 2026-12-14 §5, task 04) and the optional
 * bridge to the dates module with the per-document alerts switch (§2.3,
 * §7, task 06).
 *
 * The service uses the module schema with the service-role connection after
 * the API gate has checked module, grant, scope and ownership. The bridge is
 * only ever the Core's injected `EventLinkPort`: this module never imports the
 * dates package and never references its schema.
 */
export type EventLinkPortResolver = (options: {
  caller: Caller;
  db: QueryClient;
}) => Promise<EventLinkPort>;

export interface DocumentsDeps {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  /** Injected clock for deterministic tests and cycle dates. */
  now?: () => Date;
  /** Overrides `localization.timezone` (tests); defaults to the instance setting then UTC. */
  timezone?: string;
  /** The caller whose access resolves the Core event link port. */
  caller?: Caller;
  /** Overrides the Core `resolveEventLinkPort` (tests inject an in-memory double). */
  resolveEventLinkPort?: EventLinkPortResolver;
  /** Locale used when the bridge composes a new event title. */
  locale?: string | null;
}

export interface RenewalDocumentView {
  id: string;
  state: DocumentState;
  expires_on: string | null;
  renewed_at: string | null;
  archived_at: string | null;
  number_last4: string | null;
}

export interface DocumentRenewalCycle {
  id: string;
  document_id: string;
  expires_before: string | null;
  expires_after: string | null;
  started_on: string;
  finished_on: string | null;
  actor_id: string | null;
  /** Last four characters of the number in effect for this cycle; null if none. */
  number_last4: string | null;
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
  /** Optional replacement number when finishing a renewal; omitted keeps the current one. */
  number?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DOCUMENT_RETURNING = `id, state,
  to_char(expires_on, 'YYYY-MM-DD') as expires_on,
  renewed_at, archived_at, number_last4`;

const CYCLE_RETURNING = `id, document_id,
  to_char(expires_before, 'YYYY-MM-DD') as expires_before,
  to_char(expires_after, 'YYYY-MM-DD') as expires_after,
  to_char(started_on, 'YYYY-MM-DD') as started_on,
  to_char(finished_on, 'YYYY-MM-DD') as finished_on,
  actor_id, number_last4, created_at`;

function requireUuid(value: string, field: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DocumentsDomainError("validation_failed", `invalid ${field}`);
  }
  return value;
}

function requireActor(actorId: string | null): string {
  if (actorId === null || actorId === undefined) {
    throw new DocumentsDomainError("validation_failed", "actor id is required");
  }
  return requireUuid(actorId, "actor id");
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
    number_last4: nullableText(row.number_last4),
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
    number_last4: nullableText(row.number_last4),
    created_at: toIso(row.created_at) ?? "",
  };
}

function run<T>(deps: DocumentsDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

/** Instance timezone: injected override, then `localization.timezone`, then UTC. */
async function instanceTimezone(deps: DocumentsDeps, db: QueryClient): Promise<string> {
  if (deps.timezone) return deps.timezone;
  const { rows } = await db.query("select value from public.settings where key = $1", [
    "localization.timezone",
  ]);
  const value = rows[0]?.value;
  if (typeof value !== "string" || value.length === 0) return "UTC";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}

/** Day used for `started_on`/`finished_on` and `days_left`: `localization.timezone`, default UTC. */
export async function instanceToday(deps: DocumentsDeps, db: QueryClient): Promise<string> {
  const now = nowOf(deps);
  const timezone = await instanceTimezone(deps, db);
  return localDate(now, timezone);
}

interface LockedDocument {
  id: string;
  category_key: string;
  state: DocumentState;
  expires_on: string | null;
  alerts_enabled: boolean;
  alert_days: number[];
  archived: boolean;
  number_last4: string | null;
}

async function lockDocument(
  db: QueryClient,
  documentId: string,
  actorId: string,
): Promise<LockedDocument> {
  const { rows } = await db.query(
    `select d.id, d.category_key, d.state, d.alerts_enabled, d.alert_days,
            to_char(d.expires_on, 'YYYY-MM-DD') as expires_on,
            d.archived_at, d.owner_id, d.number_last4
       from module_papers.papers d
      where d.id = $1
      for update of d`,
    [documentId],
  );
  const row = rows[0];
  if (!row || nullableText(row.owner_id) !== actorId) {
    throw new DocumentsDomainError("not_found", "Document not found");
  }
  return {
    id: String(row.id),
    category_key: String(row.category_key),
    state: String(row.state) as DocumentState,
    expires_on: nullableText(row.expires_on),
    alerts_enabled: row.alerts_enabled === true,
    alert_days: readAlertDays(row.alert_days),
    archived: row.archived_at !== null && row.archived_at !== undefined,
    number_last4: nullableText(row.number_last4),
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
  actorId: string,
  numberLast4: string | null,
): Promise<DocumentRenewalCycle> {
  const { rows } = await db.query(
    `insert into module_papers.paper_renewals
       (document_id, expires_before, started_on, finished_on, actor_id, number_last4)
     values ($1, $2::date, $3::date, $3::date, $4::uuid, $5)
     returning ${CYCLE_RETURNING}`,
    [documentId, expiresBefore, today, actorId, numberLast4],
  );
  return toCycle(rows[0]!);
}

async function startRenewalTx(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string,
  documentId: string,
): Promise<RenewalActionResult> {
  const document = await lockDocument(db, documentId, actorId);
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
    `update module_papers.papers
        set state = $3, updated_by = $4, updated_at = $5::timestamptz
      where id = $1 and state = $2
      returning ${DOCUMENT_RETURNING}`,
    [documentId, transition.from, transition.to, actorId, now.toISOString()],
  );
  if (!updated.rows[0]) rejectTransition(documentId, document.state, transition.action);
  const cycle = await db.query(
    `insert into module_papers.paper_renewals
       (document_id, expires_before, started_on, actor_id, number_last4)
     values ($1, $2::date, $3::date, $4::uuid, $5)
     returning ${CYCLE_RETURNING}`,
    [documentId, document.expires_on, today, actorId, document.number_last4],
  );
  return { document: toDocument(updated.rows[0]!), cycle: toCycle(cycle.rows[0]!) };
}

async function cancelRenewalTx(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string,
  documentId: string,
): Promise<RenewalActionResult> {
  const document = await lockDocument(db, documentId, actorId);
  if (document.archived) {
    throw new DocumentsDomainError("document_archived", "an archived document cannot be renewed");
  }
  const transition = nextRenewalState(document.state, "cancel");
  const now = nowOf(deps);
  const today = await instanceToday(deps, db);
  const updated = await db.query(
    `update module_papers.papers
        set state = $3, updated_by = $4, updated_at = $5::timestamptz
      where id = $1 and state = $2
      returning ${DOCUMENT_RETURNING}`,
    [documentId, transition.from, transition.to, actorId, now.toISOString()],
  );
  if (!updated.rows[0]) rejectTransition(documentId, document.state, transition.action);
  const closed = await db.query(
    `update module_papers.paper_renewals
        set finished_on = $2::date,
            number_last4 = $3
      where document_id = $1 and finished_on is null
      returning ${CYCLE_RETURNING}`,
    [documentId, today, document.number_last4],
  );
  const cycle = closed.rows[0]
    ? toCycle(closed.rows[0])
    : await insertClosedCycle(
        db,
        documentId,
        document.expires_on,
        today,
        actorId,
        document.number_last4,
      );
  return { document: toDocument(updated.rows[0]!), cycle };
}

async function finishRenewalTx(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string,
  documentId: string,
  expiresOn: string | undefined,
  newNumber?: string | null,
): Promise<RenewalActionResult> {
  const document = await lockDocument(db, documentId, actorId);
  if (document.archived) {
    throw new DocumentsDomainError("document_archived", "an archived document cannot be renewed");
  }
  const transition = nextRenewalState(document.state, "finish");
  if (typeof expiresOn !== "string" || expiresOn.length === 0) {
    throw new DocumentsDomainError("validation_failed", "expires_on is required to finish a renewal");
  }
  assertExpiryAdvances(document.expires_on, expiresOn);
  let replacementNumber: string | null = null;
  if (newNumber !== undefined && newNumber !== null) {
    if (typeof newNumber !== "string") {
      throw new DocumentsDomainError("validation_failed", "number must be a string");
    }
    if (newNumber.trim().length > 0) replacementNumber = normalizeDocumentNumber(newNumber);
  }
  const nextLast4 =
    replacementNumber === null ? document.number_last4 : numberLast4(replacementNumber);
  const now = nowOf(deps);
  const nowIso = now.toISOString();
  const today = await instanceToday(deps, db);
  const updated = await db.query(
    `update module_papers.papers
        set state = $3,
            expires_on = $6::date,
            number_last4 = $7,
            renewed_at = $5::timestamptz,
            updated_by = $4,
            updated_at = $5::timestamptz
      where id = $1 and state = $2
      returning ${DOCUMENT_RETURNING}`,
    [documentId, transition.from, transition.to, actorId, nowIso, expiresOn, nextLast4],
  );
  if (!updated.rows[0]) rejectTransition(documentId, document.state, transition.action);
  if (replacementNumber !== null) {
    await db.query(
      `insert into module_papers.paper_numbers
         (document_id, number, created_at, updated_at)
       values ($1, $2, $3::timestamptz, $3::timestamptz)
       on conflict (document_id) do update
         set number = excluded.number, updated_at = excluded.updated_at`,
      [documentId, replacementNumber, nowIso],
    );
  }
  const closed = await db.query(
    `update module_papers.paper_renewals
        set expires_before = $2::date,
            expires_after = $3::date,
            finished_on = $4::date,
            number_last4 = $5
      where document_id = $1 and finished_on is null
      returning ${CYCLE_RETURNING}`,
    [documentId, document.expires_on, expiresOn, today, document.number_last4],
  );
  let cycle: DocumentRenewalCycle;
  if (closed.rows[0]) {
    cycle = toCycle(closed.rows[0]);
  } else {
    const { rows } = await db.query(
      `insert into module_papers.paper_renewals
         (document_id, expires_before, expires_after, started_on, finished_on, actor_id, number_last4)
       values ($1, $2::date, $3::date, $4::date, $4::date, $5::uuid, $6)
       returning ${CYCLE_RETURNING}`,
      [documentId, document.expires_on, expiresOn, today, actorId, document.number_last4],
    );
    cycle = toCycle(rows[0]!);
  }
  if (document.alerts_enabled) {
    await pushExpiryUpdateBestEffort(
      deps,
      db,
      actorId,
      {
        id: documentId,
        category_key: document.category_key,
        expires_on: expiresOn,
        alerts_enabled: document.alerts_enabled,
        alert_days: document.alert_days,
      },
      expiresOn,
      now,
    );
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
  number?: string | null,
): Promise<RenewalActionResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  return run(deps, (db) => finishRenewalTx(deps, db, actor, id, expiresOn, number));
}

/** One entry point for `POST /papers/{id}/renewal`: start, finish or cancel. */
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
  return finishRenewal(
    deps,
    actorId,
    documentId,
    input.expiresOn ?? input.expires_on ?? "",
    input.number,
  );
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
    await lockOwnedDocument(db, id, actor);
    const { rows } = await db.query(
      `update module_papers.papers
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

/**
 * Every cycle of the caller's own document, newest first; renewals never
 * delete earlier ones and another user's document answers no rows.
 */
export async function listRenewalHistory(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<DocumentRenewalCycle[]> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const { rows } = await deps.db.query(
    `select r.id, r.document_id,
            to_char(r.expires_before, 'YYYY-MM-DD') as expires_before,
            to_char(r.expires_after, 'YYYY-MM-DD') as expires_after,
            to_char(r.started_on, 'YYYY-MM-DD') as started_on,
            to_char(r.finished_on, 'YYYY-MM-DD') as finished_on,
            r.actor_id, r.number_last4, r.created_at
       from module_papers.paper_renewals r
       join module_papers.papers d on d.id = r.document_id
      where r.document_id = $1
        and d.owner_id = $2
      order by r.started_on desc, r.created_at desc, r.id desc`,
    [id, actor],
  );
  return rows.map(toCycle);
}

// --- Document numbers (spec 2026-12-14 §4.2, §8.1, §10.1) ------------------


/**
 * The projection every listing and detail read returns. It selects only
 * `papers` columns and `number_last4`: the query never touches
 * `paper_numbers`, so a listing cannot leak the full number even by
 * accident. `alerts_enabled` is the persisted opt-in switch; whether the
 * switch is offered additionally depends on an expiry and `available()`.
 */
export interface DocumentSummary {
  id: string;
  category_key: string;
  title: string | null;
  subject: string | null;
  issuer: string | null;
  number_last4: string | null;
  issued_on: string | null;
  expires_on: string | null;
  state: DocumentState;
  archived_at: string | null;
  renewed_at: string | null;
  alerts_enabled: boolean;
  /** Days before expiry on which the linked Dates event reminds, descending. */
  alert_days: number[];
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

/** What the detail, write results and clients see of the event bridge. */
export type DocumentEventLinkStatus =
  | "offered"
  | "linked"
  | "unsynced"
  | "dismissed"
  | "pending_removal";

export interface DocumentEventLinkView {
  status: DocumentEventLinkStatus;
  synced_expires_on: string | null;
  last_error: string | null;
  dismissed_at: string | null;
  removal_requested_at: string | null;
}

export interface DocumentWriteResult {
  document: DocumentSummary;
  event_link: DocumentEventLinkView | null;
}

export interface DocumentDetailResult {
  document: DocumentSummary;
  event_link: DocumentEventLinkView | null;
}

interface DocumentEventLinkRow {
  id: string;
  record_id: string;
  document_id: string | null;
  source_field: "expires_on";
  synced_expires_on: string | null;
  removal_requested_at: string | null;
  dismissed_at: string | null;
  last_error: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const DOCUMENT_SUMMARY_SELECT = `d.id,
  d.category_key, d.title, d.subject, d.issuer,
  d.number_last4,
  to_char(d.issued_on, 'YYYY-MM-DD') as issued_on,
  to_char(d.expires_on, 'YYYY-MM-DD') as expires_on,
  d.state, d.archived_at, d.renewed_at, d.alerts_enabled, d.alert_days,
  d.created_at, d.updated_at`;

const DOCUMENT_SUMMARY_RETURNING = `id, category_key, title, subject, issuer,
  number_last4,
  to_char(issued_on, 'YYYY-MM-DD') as issued_on,
  to_char(expires_on, 'YYYY-MM-DD') as expires_on,
  state, archived_at, renewed_at, alerts_enabled, alert_days,
  created_at, updated_at`;

const LINK_COLUMNS = `id, record_id, document_id, source_field,
  to_char(synced_expires_on, 'YYYY-MM-DD') as synced_expires_on,
  removal_requested_at, dismissed_at, last_error, created_by, created_at, updated_at`;

const LINK_COLUMNS_L = `l.id, l.record_id, l.document_id, l.source_field,
  to_char(l.synced_expires_on, 'YYYY-MM-DD') as synced_expires_on,
  l.removal_requested_at, l.dismissed_at, l.last_error, l.created_by,
  l.created_at, l.updated_at`;

function toSummary(row: Record<string, unknown>): DocumentSummary {
  return {
    id: String(row.id),
    category_key: String(row.category_key),
    title: nullableText(row.title),
    subject: nullableText(row.subject),
    issuer: nullableText(row.issuer),
    number_last4: nullableText(row.number_last4),
    issued_on: nullableText(row.issued_on),
    expires_on: nullableText(row.expires_on),
    state: String(row.state) as DocumentState,
    archived_at: toIso(row.archived_at),
    renewed_at: toIso(row.renewed_at),
    alerts_enabled: row.alerts_enabled === true,
    alert_days: readAlertDays(row.alert_days),
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

function toLinkRow(row: Record<string, unknown>): DocumentEventLinkRow {
  return {
    id: String(row.id),
    record_id: String(row.record_id),
    document_id: nullableText(row.document_id),
    source_field: "expires_on",
    synced_expires_on: nullableText(row.synced_expires_on),
    removal_requested_at: toIso(row.removal_requested_at),
    dismissed_at: toIso(row.dismissed_at),
    last_error: nullableText(row.last_error),
    created_by: nullableText(row.created_by),
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

function callerFor(deps: DocumentsDeps, actorId: string | null): Caller {
  if (deps.caller) return deps.caller;
  if (actorId) return { kind: "session", userId: actorId, role: "user" };
  return { kind: "anon" };
}

async function resolveDocumentEventPort(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string | null,
): Promise<EventLinkPort> {
  const resolver = deps.resolveEventLinkPort ?? defaultResolveEventLinkPort;
  return resolver({ caller: callerFor(deps, actorId), db });
}

async function portIsAvailable(port: EventLinkPort): Promise<boolean> {
  try {
    return (await port.available()) === true;
  } catch {
    return false;
  }
}

/**
 * Whether the Core event port answers `available()` for this caller: the
 * panel asks before painting the create-form event question or an alerts
 * switch, so no event copy appears when the dates module is not available.
 * A resolver failure degrades to unavailable, never to an error page.
 */
export async function isDocumentEventLinkAvailable(
  deps: DocumentsDeps,
  actorId: string | null,
): Promise<boolean> {
  const actor = requireActor(actorId);
  try {
    return await run(deps, async (db) => {
      const port = await resolveDocumentEventPort(deps, db, actor);
      return portIsAvailable(port);
    });
  } catch {
    return false;
  }
}

function eventLinkErrorCode(error: unknown): string {
  return error instanceof EventLinkError ? error.code : "unavailable";
}

/**
 * Response errors of an explicit switch-on or event-link request: an
 * `EventLinkError` becomes the module's typed code; any other failure degrades
 * to `unavailable` (C3) instead of leaking another module's error.
 */
function eventLinkFailure(error: unknown): DocumentsDomainError {
  const code = error instanceof EventLinkError ? error.code : "unavailable";
  switch (code) {
    case "invalid_input":
      return new DocumentsDomainError(
        "event_link_invalid_input",
        "the event link request was rejected as invalid",
      );
    case "source_mismatch":
      return new DocumentsDomainError(
        "event_link_source_mismatch",
        "the event link source did not match the requested document",
      );
    case "no_access":
      return new DocumentsDomainError(
        "event_link_no_access",
        "the caller cannot access the dates module",
      );
    default:
      return new DocumentsDomainError(
        "event_link_unavailable",
        "the dates module is not available",
      );
  }
}

function linkViewFor(
  document: Pick<DocumentSummary, "expires_on" | "archived_at">,
  link: DocumentEventLinkRow | null,
  available: boolean,
): DocumentEventLinkView | null {
  if (!available) return null;
  if (!link) {
    if (document.expires_on === null || document.archived_at !== null) return null;
    return {
      status: "offered",
      synced_expires_on: null,
      last_error: null,
      dismissed_at: null,
      removal_requested_at: null,
    };
  }
  let status: DocumentEventLinkStatus;
  if (link.removal_requested_at !== null) status = "pending_removal";
  else if (link.dismissed_at !== null) status = "dismissed";
  else if (
    link.last_error !== null ||
    link.synced_expires_on === null ||
    link.synced_expires_on !== document.expires_on
  ) {
    status = "unsynced";
  } else {
    status = "linked";
  }
  return {
    status,
    synced_expires_on: link.synced_expires_on,
    last_error: link.last_error,
    dismissed_at: link.dismissed_at,
    removal_requested_at: link.removal_requested_at,
  };
}

async function selectLinkByRecordId(
  db: QueryClient,
  recordId: string,
  lock = false,
): Promise<DocumentEventLinkRow | null> {
  const { rows } = await db.query(
    `select ${LINK_COLUMNS}
       from module_papers.paper_event_links
      where record_id = $1
      ${lock ? "for update" : ""}`,
    [recordId],
  );
  return rows[0] ? toLinkRow(rows[0]) : null;
}

async function deleteLinkByRecordId(db: QueryClient, recordId: string): Promise<void> {
  await db.query("delete from module_papers.paper_event_links where record_id = $1", [
    recordId,
  ]);
}

async function recordLinkError(
  db: QueryClient,
  linkId: string,
  error: unknown,
  nowIso: string,
): Promise<void> {
  const code = eventLinkErrorCode(error).slice(0, 120);
  await db.query(
    `update module_papers.paper_event_links
        set last_error = $2, updated_at = $3::timestamptz
      where id = $1`,
    [linkId, code, nowIso],
  );
}

async function sealLink(
  db: QueryClient,
  linkId: string,
  expiresOn: string,
  nowIso: string,
): Promise<void> {
  await db.query(
    `update module_papers.paper_event_links
        set synced_expires_on = $2::date,
            last_error = null,
            dismissed_at = null,
            updated_at = $3::timestamptz
      where id = $1`,
    [linkId, expiresOn, nowIso],
  );
}

function bridgeInput(
  document: DocumentEventDocument,
  timezone: string,
  now: Date,
  locale: string | null | undefined,
): EventLinkInput {
  return documentEventInput(document, { locale, timezone, now });
}

function reminderKey(reminder: { value: number; unit: string }): string {
  return `${reminder.unit}:${reminder.value}`;
}

function sameReminders(
  left: readonly { value: number; unit: string }[],
  right: readonly { value: number; unit: string }[],
): boolean {
  if (left.length !== right.length) return false;
  const keys = new Set(left.map(reminderKey));
  if (keys.size !== left.length) return false;
  return right.every((reminder) => keys.has(reminderKey(reminder)));
}

/**
 * Lazy reconciliation of one live link (spec §7.7): `get`, compare the
 * returned date-only `startsAt` with `expires_on`, `update` only when it
 * differs and seal `synced_expires_on`; a `get` `null` on a non-dismissed
 * link tries `create` once, checks `get` again and marks the link dismissed
 * if the event remains absent. Every failure is recorded in `last_error` and
 * never breaks the read.
 */
async function reconcileDocumentEventLink(
  db: QueryClient,
  port: EventLinkPort,
  link: DocumentEventLinkRow,
  document: Pick<DocumentSummary, "id" | "category_key" | "expires_on" | "alert_days">,
  options: { timezone: string; now: Date; locale: string | null | undefined },
): Promise<void> {
  if (link.removal_requested_at !== null) return;
  if (link.dismissed_at !== null) return;
  if (document.expires_on === null) return;
  const nowIso = options.now.toISOString();
  const source = documentEventSource(document.id);
  const input = () =>
    bridgeInput(
      {
        id: document.id,
        category_key: document.category_key,
        expires_on: document.expires_on,
        alert_days: document.alert_days,
      },
      options.timezone,
      options.now,
      options.locale,
    );

  let view;
  try {
    view = await port.get(source);
  } catch (error) {
    await recordLinkError(db, link.id, error, nowIso);
    return;
  }

  if (view === null) {
    try {
      await port.create(source, input());
    } catch (error) {
      await recordLinkError(db, link.id, error, nowIso);
      return;
    }
    let after;
    try {
      after = await port.get(source);
    } catch (error) {
      await recordLinkError(db, link.id, error, nowIso);
      return;
    }
    if (after === null) {
      // The dates module remembers the dismissal for this source: stop
      // retrying until the user explicitly asks to regenerate it.
      await db.query(
        `update module_papers.paper_event_links
            set dismissed_at = $2::timestamptz,
                last_error = null,
                updated_at = $2::timestamptz
          where id = $1`,
        [link.id, nowIso],
      );
      return;
    }
    await sealLink(db, link.id, document.expires_on, nowIso);
    return;
  }

  const expected = input();
  const remindersMatch = sameReminders(view.reminders, expected.reminders);
  if (view.startsAt !== document.expires_on || !remindersMatch) {
    try {
      await port.update(source, expected);
    } catch (error) {
      await recordLinkError(db, link.id, error, nowIso);
      return;
    }
  }
  if (
    link.synced_expires_on !== document.expires_on ||
    link.last_error !== null ||
    view.startsAt !== document.expires_on ||
    !remindersMatch
  ) {
    await sealLink(db, link.id, document.expires_on, nowIso);
  }
}

/**
 * Drains pending removals (`removal_requested_at`): one idempotent `remove`
 * per row, deleting the link when the port answers. A failed call is kept
 * with `last_error` for the next read.
 *
 * Owner-scoped (F-07): only the actor's own links are drained, so one member
 * listing their papers never executes — or is recorded as the actor of —
 * another member's queued removal. `created_by` is the immutable owner bound at
 * enqueue time.
 */
async function drainPendingRemovals(
  db: QueryClient,
  port: EventLinkPort,
  actor: string,
  nowIso: string,
): Promise<void> {
  const { rows } = await db.query(
    `select ${LINK_COLUMNS}
       from module_papers.paper_event_links
      where removal_requested_at is not null
        and created_by = $2
      order by removal_requested_at asc, id asc
      limit $1`,
    [RECONCILE_PER_PAGE, actor],
  );
  for (const row of rows) {
    const link = toLinkRow(row);
    try {
      await port.remove(documentEventSource(link.record_id));
      await db.query("delete from module_papers.paper_event_links where id = $1", [link.id]);
    } catch (error) {
      await recordLinkError(db, link.id, error, nowIso);
    }
  }
}

/** List-page reconciliation for changed rows only, capped per read (§7.7). */
async function reconcileListEventLinks(
  db: QueryClient,
  port: EventLinkPort,
  actor: string | null,
  options: { timezone: string; now: Date; locale: string | null | undefined },
): Promise<void> {
  const nowIso = options.now.toISOString();
  if (actor === null) return;
  const { rows } = await db.query(
    `select ${LINK_COLUMNS_L}
       from module_papers.paper_event_links l
       join module_papers.papers d on d.id = l.document_id
      where l.document_id is not null
        and l.removal_requested_at is null
        and l.dismissed_at is null
        and d.alerts_enabled = true
        and d.expires_on is not null
        and (l.synced_expires_on is distinct from d.expires_on or l.last_error is not null)
        and d.owner_id = $2
      order by l.updated_at asc, l.id asc
      limit $1`,
    [RECONCILE_PER_PAGE, actor],
  );
  for (const row of rows) {
    const link = toLinkRow(row);
    if (!link.document_id) continue;
    const { rows: docRows } = await db.query(
      `select ${DOCUMENT_SUMMARY_SELECT}
         from module_papers.papers d
        where d.id = ($1)::uuid
          and d.owner_id = $2`,
      [link.document_id, actor],
    );
    if (!docRows[0]) continue;
    await reconcileDocumentEventLink(db, port, link, toSummary(docRows[0]), options);
  }
}

async function lockOwnedDocument(db: QueryClient, documentId: string, actorId: string): Promise<void> {
  const { rows } = await db.query(
    `select d.id
       from module_papers.papers d
      where d.id = $1 and d.owner_id = $2
      for update of d`,
    [documentId, actorId],
  );
  if (!rows[0]) throw new DocumentsDomainError("not_found", "Document not found");
}

/** The caller's own documents without the full number: only `number_last4`. */
export async function listDocumentSummaries(
  deps: DocumentsDeps,
  actorId: string | null,
): Promise<DocumentSummary[]> {
  const actor = requireActor(actorId);
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `select ${DOCUMENT_SUMMARY_SELECT}
         from module_papers.papers d
        where d.owner_id = $1
        order by d.created_at desc, d.id desc`,
      [actor],
    );
    try {
      const port = await resolveDocumentEventPort(deps, db, actor);
      if (await portIsAvailable(port)) {
        const now = nowOf(deps);
        const timezone = await instanceTimezone(deps, db);
        await drainPendingRemovals(db, port, actor, now.toISOString());
        await reconcileListEventLinks(db, port, actor, {
          timezone,
          now,
          locale: deps.locale ?? "en",
        });
      }
    } catch {
      // Lazy reconciliation never breaks a read: the link stays visible as
      // unsynchronized and is retried on the next read.
    }
    return rows.map((row) => toSummary(row));
  });
}

/**
 * One visible document without the full number, or a uniform 404. Opening the
 * detail drains pending removals and reconciles its own live link when the
 * port is available; with the port unavailable nothing about the link is
 * touched and `event_link` is null.
 */
export async function getDocumentDetail(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<DocumentDetailResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `select ${DOCUMENT_SUMMARY_SELECT}
         from module_papers.papers d
        where d.id = $1
          and d.owner_id = $2`,
      [id, actor],
    );
    const row = rows[0];
    if (!row) throw new DocumentsDomainError("not_found", "Document not found");
    const document = toSummary(row);
    let available = false;
    try {
      const port = await resolveDocumentEventPort(deps, db, actor);
      available = await portIsAvailable(port);
      if (available) {
        const now = nowOf(deps);
        const timezone = await instanceTimezone(deps, db);
        await drainPendingRemovals(db, port, actor, now.toISOString());
        const link = await selectLinkByRecordId(db, id, true);
        if (link) {
          await reconcileDocumentEventLink(db, port, link, document, {
            timezone,
            now,
            locale: deps.locale ?? "en",
          });
        }
      }
    } catch {
      // Never break the read on a bridge failure; keep the last sealed state.
    }
    const link = await selectLinkByRecordId(db, id);
    return { document, event_link: linkViewFor(document, link, available) };
  });
}

/** One visible document without the full number, or a uniform 404. */
export async function getDocumentSummary(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<DocumentSummary> {
  return (await getDocumentDetail(deps, actorId, documentId)).document;
}

/**
 * Stores or clears the full number in `paper_numbers` and mirrors its last
 * four characters in `papers.number_last4`. The last four characters are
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
    await lockOwnedDocument(db, id, actor);
    const last4 = normalized === null ? null : numberLast4(normalized);
    await db.query(
      `update module_papers.papers
          set number_last4 = $2, updated_by = $3, updated_at = $4::timestamptz
        where id = $1`,
      [id, last4, actor, now],
    );
    if (normalized === null) {
      await db.query("delete from module_papers.paper_numbers where document_id = $1", [id]);
    } else {
      await db.query(
        `insert into module_papers.paper_numbers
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
 * The only query that reads the full number. Ownership is checked before the
 * value is returned; a missing document, another user's document and a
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
       from module_papers.papers d
       left join module_papers.paper_numbers dn on dn.document_id = d.id
      where d.id = $1
        and d.owner_id = $2`,
    [id, actor],
  );
  const number = rows[0] ? nullableText(rows[0].number) : null;
  if (number === null || number.length === 0) {
    throw new DocumentsDomainError("not_found", "Document not found");
  }
  return { number };
}

// --- Event bridge and alerts switch (spec 2026-12-14 §2.3, §7, task 06) ----

function hasOwn<T extends object>(value: T, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function optionalDay(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !isCalendarDate(value)) {
    throw new DocumentsDomainError(
      "validation_failed",
      `${field} must be a real calendar day (YYYY-MM-DD)`,
      { field },
    );
  }
  return value;
}

function optionalText(value: unknown, field: string, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new DocumentsDomainError("validation_failed", `${field} must be a string`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength) {
    throw new DocumentsDomainError(
      "validation_failed",
      `${field} must be at most ${maxLength} characters`,
      { field },
    );
  }
  return trimmed;
}

function assertKnownCategory(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new DocumentsDomainError("validation_failed", "category_key is required", {
      field: "category_key",
    });
  }
  try {
    requireCategory(value);
  } catch {
    throw new DocumentsDomainError("category_not_found", `unknown category: ${value}`, {
      category_key: value,
    });
  }
  return value;
}

function parseState(value: unknown): DocumentState {
  if (value !== "pending" && value !== "in_progress" && value !== "renewed") {
    throw new DocumentsDomainError(
      "validation_failed",
      "state must be pending, in_progress or renewed",
      { field: "state" },
    );
  }
  return value;
}

async function lockOwnedSummary(
  db: QueryClient,
  documentId: string,
  actorId: string,
): Promise<DocumentSummary> {
  const { rows } = await db.query(
    `select ${DOCUMENT_SUMMARY_SELECT}
       from module_papers.papers d
      where d.id = $1 and d.owner_id = $2
      for update of d`,
    [documentId, actorId],
  );
  const row = rows[0];
  if (!row) throw new DocumentsDomainError("not_found", "Document not found");
  return toSummary(row);
}

async function insertEventLink(
  db: QueryClient,
  documentId: string,
  expiresOn: string,
  actorId: string | null,
  nowIso: string,
): Promise<DocumentEventLinkRow> {
  const { rows } = await db.query(
    `insert into module_papers.paper_event_links
       (record_id, document_id, source_field, synced_expires_on,
        created_by, created_at, updated_at)
     values ($1, $1, 'expires_on', $2::date, $3, $4::timestamptz, $4::timestamptz)
     returning ${LINK_COLUMNS}`,
    [documentId, expiresOn, actorId, nowIso],
  );
  return toLinkRow(rows[0]!);
}

/**
 * Best-effort date push after a saved change (edit, renewal): `update` before
 * responding; a failure keeps the document and switch and records
 * `last_error`, leaving `synced_expires_on` behind so the next read retries.
 */
async function pushExpiryUpdateBestEffort(
  deps: DocumentsDeps,
  db: QueryClient,
  actorId: string | null,
  document: {
    id: string;
    category_key: string;
    expires_on: string | null;
    alerts_enabled: boolean;
    alert_days: number[];
  },
  newExpiresOn: string,
  now: Date,
): Promise<void> {
  if (!document.alerts_enabled) return;
  if (document.expires_on === null) return;
  const link = await selectLinkByRecordId(db, document.id, true);
  if (!link) return;
  if (link.dismissed_at !== null || link.removal_requested_at !== null) return;
  const nowIso = now.toISOString();
  try {
    const port = await resolveDocumentEventPort(deps, db, actorId);
    if (!(await portIsAvailable(port))) {
      await recordLinkError(db, link.id, new EventLinkError("unavailable"), nowIso);
      return;
    }
    const timezone = await instanceTimezone(deps, db);
    const input = bridgeInput(
      {
        id: document.id,
        category_key: document.category_key,
        expires_on: newExpiresOn,
        alert_days: document.alert_days,
      },
      timezone,
      now,
      deps.locale ?? "en",
    );
    await port.update(documentEventSource(document.id), input);
    await sealLink(db, link.id, newExpiresOn, nowIso);
  } catch (error) {
    await recordLinkError(db, link.id, error, nowIso);
  }
}

export interface CreateDocumentInput {
  category_key: string;
  title?: string | null;
  subject?: string | null;
  issuer?: string | null;
  number?: string | null;
  issued_on?: string | null;
  expires_on?: string | null;
  state?: DocumentState | null;
  alerts_enabled?: boolean | null;
  alert_days?: number[] | null;
  locale?: string | null;
}

/**
 * Creates a document. `alerts_enabled` starts false; turning it on in the
 * same write requires an expiry and an available port, creates the event
 * before responding and only persists the switch if the port answers.
 */
export async function createDocument(
  deps: DocumentsDeps,
  actorId: string | null,
  input: CreateDocumentInput,
): Promise<DocumentWriteResult> {
  const actor = requireActor(actorId);
  const categoryKey = assertKnownCategory(input.category_key);
  const title = optionalText(input.title, "title", 120);
  const subject = optionalText(input.subject, "subject", 60);
  const issuer = optionalText(input.issuer, "issuer", 80);
  const issuedOn = optionalDay(input.issued_on, "issued_on");
  const expiresOn = optionalDay(input.expires_on, "expires_on");
  if (issuedOn !== null && expiresOn !== null && expiresOn < issuedOn) {
    throw new DocumentsDomainError(
      "validation_failed",
      "expires_on must be on or after issued_on",
    );
  }
  const state = input.state === undefined || input.state === null ? "pending" : parseState(input.state);
  if (state !== "pending" && expiresOn === null) {
    throw new DocumentsDomainError("validation_failed", "this state requires an expiry date");
  }
  const requestedAlerts = input.alerts_enabled === true;
  if (requestedAlerts && expiresOn === null) {
    throw new DocumentsDomainError(
      "alerts_require_expiry",
      "alerts require an expiry date on the document",
    );
  }
  const alertDays =
    hasOwn(input, "alert_days") && input.alert_days !== null && input.alert_days !== undefined
      ? normalizeAlertDays(input.alert_days)
      : [...DEFAULT_ALERT_DAYS];
  const normalizedNumber = hasOwn(input, "number") ? normalizeDocumentNumber(input.number) : null;
  const now = nowOf(deps);
  const nowIso = now.toISOString();

  return run(deps, async (db) => {
    const last4 = normalizedNumber === null ? null : numberLast4(normalizedNumber);
    const { rows } = await db.query(
      `insert into module_papers.papers
         (category_key, title, subject, issuer, number_last4, issued_on,
          expires_on, state, owner_id, renewed_at, created_by, updated_by,
          created_at, updated_at, alert_days)
       values ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9,
               case when $8 = 'renewed' then $10::timestamptz else null end,
               $9, $9, $10::timestamptz, $10::timestamptz, $11::int[])
       returning ${DOCUMENT_SUMMARY_RETURNING}`,
      [
        categoryKey,
        title,
        subject,
        issuer,
        last4,
        issuedOn,
        expiresOn,
        state,
        actor,
        nowIso,
        alertDays,
      ],
    );
    let document = toSummary(rows[0]!);
    if (normalizedNumber !== null) {
      await db.query(
        `insert into module_papers.paper_numbers
           (document_id, number, created_at, updated_at)
         values ($1, $2, $3::timestamptz, $3::timestamptz)`,
        [document.id, normalizedNumber, nowIso],
      );
    }
    const port = await resolveDocumentEventPort(deps, db, actor);
    const available = await portIsAvailable(port);
    if (requestedAlerts) {
      if (!available) {
        throw new DocumentsDomainError(
          "event_link_unavailable",
          "the dates module is not available",
        );
      }
      const timezone = await instanceTimezone(deps, db);
      const eventInput = bridgeInput(
        {
          id: document.id,
          category_key: categoryKey,
          expires_on: expiresOn,
          alert_days: alertDays,
        },
        timezone,
        now,
        input.locale ?? deps.locale ?? "en",
      );
      try {
        await port.create(documentEventSource(document.id), eventInput);
      } catch (error) {
        throw eventLinkFailure(error);
      }
      await insertEventLink(db, document.id, expiresOn!, actor, nowIso);
      const updated = await db.query(
        `update module_papers.papers
            set alerts_enabled = true, updated_at = $2::timestamptz
          where id = $1
          returning ${DOCUMENT_SUMMARY_RETURNING}`,
        [document.id, nowIso],
      );
      document = toSummary(updated.rows[0]!);
    }
    const link = await selectLinkByRecordId(db, document.id);
    return { document, event_link: linkViewFor(document, link, available) };
  });
}

export interface UpdateDocumentInput {
  category_key?: string;
  title?: string | null;
  subject?: string | null;
  issuer?: string | null;
  number?: string | null;
  issued_on?: string | null;
  expires_on?: string | null;
  state?: DocumentState;
  alerts_enabled?: boolean;
  alert_days?: number[];
  locale?: string | null;
}

/**
 * Edits a document and its alerts switch (spec §7.10):
 * - `alerts_enabled: true` requires expiry and available port, and creates or
 *   updates the event before the write is committed; a failure rejects the
 *   write and keeps the switch unchanged. On a dismissed link it regenerates.
 * - `alerts_enabled: false` calls `remove` first; if it fails the link and
 *   switch are preserved and the write is rejected.
 * - Changing `expires_on` while alerts are on calls `update`; if that fails
 *   the document is saved anyway with `last_error` and the switch stays on.
 * - Removing the expiry turns the switch off and requests removal (pending
 *   when the bridge is unavailable instead of blocking the edit).
 */
export async function updateDocument(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
  input: UpdateDocumentInput,
): Promise<DocumentWriteResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const now = nowOf(deps);
  const nowIso = now.toISOString();

  return run(deps, async (db) => {
    const document = await lockOwnedSummary(db, id, actor);
    const categoryKey = hasOwn(input, "category_key")
      ? assertKnownCategory(input.category_key)
      : document.category_key;
    const title = hasOwn(input, "title")
      ? optionalText(input.title, "title", 120)
      : document.title;
    const subject = hasOwn(input, "subject")
      ? optionalText(input.subject, "subject", 60)
      : document.subject;
    const issuer = hasOwn(input, "issuer")
      ? optionalText(input.issuer, "issuer", 80)
      : document.issuer;
    const issuedOn = hasOwn(input, "issued_on")
      ? optionalDay(input.issued_on, "issued_on")
      : document.issued_on;
    const expiresOn = hasOwn(input, "expires_on")
      ? optionalDay(input.expires_on, "expires_on")
      : document.expires_on;
    if (issuedOn !== null && expiresOn !== null && expiresOn < issuedOn) {
      throw new DocumentsDomainError(
        "validation_failed",
        "expires_on must be on or after issued_on",
      );
    }
    const state = hasOwn(input, "state") ? parseState(input.state) : document.state;
    if (state !== "pending" && expiresOn === null) {
      throw new DocumentsDomainError("validation_failed", "this state requires an expiry date");
    }
    const hasNumber = hasOwn(input, "number");
    const normalizedNumber = hasNumber ? normalizeDocumentNumber(input.number) : null;
    const last4 = hasNumber
      ? normalizedNumber === null
        ? null
        : numberLast4(normalizedNumber)
      : document.number_last4;

    const alertsSpecified = hasOwn(input, "alerts_enabled");
    if (alertsSpecified && typeof input.alerts_enabled !== "boolean") {
      throw new DocumentsDomainError("validation_failed", "alerts_enabled must be a boolean");
    }
    const explicitAlerts = alertsSpecified ? Boolean(input.alerts_enabled) : null;
    const alertDaysSpecified = hasOwn(input, "alert_days");
    const alertDays = alertDaysSpecified
      ? normalizeAlertDays(input.alert_days)
      : document.alert_days;
    const alertDaysChanged =
      alertDaysSpecified && !sameAlertDays(alertDays, document.alert_days);
    const expiryRemoved = document.expires_on !== null && expiresOn === null;
    if (explicitAlerts === true && expiresOn === null) {
      throw new DocumentsDomainError(
        "alerts_require_expiry",
        "alerts require an expiry date on the document",
      );
    }
    if (explicitAlerts === true && document.archived_at !== null) {
      throw new DocumentsDomainError(
        "document_archived",
        "an archived document cannot enable alerts",
      );
    }
    let finalAlerts = explicitAlerts === null ? document.alerts_enabled : explicitAlerts;

    const existingLink = await selectLinkByRecordId(db, id, true);
    const port = await resolveDocumentEventPort(deps, db, actor);
    const available = await portIsAvailable(port);
    const timezone = await instanceTimezone(deps, db);
    const locale = input.locale ?? deps.locale ?? "en";
    const source = documentEventSource(id);
    let pushExpiry = false;

    if (expiryRemoved) {
      // Removing the expiry always turns the switch off and unlinks; if the
      // bridge cannot answer, the removal is kept pending for the next read.
      finalAlerts = false;
      if (existingLink !== null) {
        if (available) {
          try {
            await port.remove(source);
            await deleteLinkByRecordId(db, id);
          } catch (error) {
            await db.query(
              `update module_papers.paper_event_links
                  set removal_requested_at = $2::timestamptz,
                      last_error = $3,
                      updated_at = $2::timestamptz
                where id = $1`,
              [existingLink.id, nowIso, eventLinkErrorCode(error)],
            );
          }
        } else {
          await db.query(
            `update module_papers.paper_event_links
                set removal_requested_at = $2::timestamptz,
                    last_error = $3,
                    updated_at = $2::timestamptz
              where id = $1`,
            [existingLink.id, nowIso, "unavailable"],
          );
        }
      }
    } else if (document.alerts_enabled && explicitAlerts === false) {
      // Turning the switch off: `remove` must answer before the switch flips.
      try {
        if (!available) throw new EventLinkError("unavailable");
        await port.remove(source);
      } catch {
        throw new DocumentsDomainError(
          "event_link_sync_failed",
          "the linked event could not be removed",
        );
      }
      await deleteLinkByRecordId(db, id);
      finalAlerts = false;
    } else if (finalAlerts) {
      const dismissed = existingLink?.dismissed_at != null;
      if (!document.alerts_enabled || dismissed) {
        // Turning on, or regenerating an explicitly dismissed link.
        if (!available) {
          throw new DocumentsDomainError(
            "event_link_unavailable",
            "the dates module is not available",
          );
        }
        const eventInput = bridgeInput(
          { id, category_key: categoryKey, expires_on: expiresOn, alert_days: alertDays },
          timezone,
          now,
          locale,
        );
        if (existingLink !== null) {
          if (dismissed) {
            try {
              await port.remove(source);
              await port.create(source, eventInput);
            } catch (error) {
              throw eventLinkFailure(error);
            }
            await db.query(
              `update module_papers.paper_event_links
                  set dismissed_at = null,
                      removal_requested_at = null,
                      synced_expires_on = $2::date,
                      last_error = null,
                      updated_at = $3::timestamptz
                where id = $1`,
              [existingLink.id, expiresOn, nowIso],
            );
          } else {
            try {
              await port.update(source, eventInput);
            } catch (error) {
              throw eventLinkFailure(error);
            }
            await db.query(
              `update module_papers.paper_event_links
                  set removal_requested_at = null,
                      synced_expires_on = $2::date,
                      last_error = null,
                      updated_at = $3::timestamptz
                where id = $1`,
              [existingLink.id, expiresOn, nowIso],
            );
          }
        } else {
          try {
            await port.create(source, eventInput);
          } catch (error) {
            throw eventLinkFailure(error);
          }
          await insertEventLink(db, id, expiresOn!, actor, nowIso);
        }
        finalAlerts = true;
      } else {
        finalAlerts = true;
        const shouldSync =
          explicitAlerts === true ||
          alertDaysChanged ||
          (expiresOn !== null && expiresOn !== document.expires_on);
        if (shouldSync && expiresOn !== null) {
          if (existingLink !== null) {
            if (
              existingLink.dismissed_at === null &&
              existingLink.removal_requested_at === null
            ) {
              pushExpiry = true;
            }
          } else if (explicitAlerts === true) {
            if (!available) {
              throw new DocumentsDomainError(
                "event_link_unavailable",
                "the dates module is not available",
              );
            }
            const eventInput = bridgeInput(
              { id, category_key: categoryKey, expires_on: expiresOn, alert_days: alertDays },
              timezone,
              now,
              locale,
            );
            try {
              await port.create(source, eventInput);
            } catch (error) {
              throw eventLinkFailure(error);
            }
            await insertEventLink(db, id, expiresOn, actor, nowIso);
          }
        }
      }
    } else {
      finalAlerts = false;
    }

    const renewedAt =
      state === "renewed" ? (document.renewed_at ?? nowIso) : null;
    const updated = await db.query(
      `update module_papers.papers
          set category_key = $2,
              subject = $3,
              issuer = $4,
              issued_on = $5::date,
              expires_on = $6::date,
              number_last4 = $7,
              state = $8,
              renewed_at = $9::timestamptz,
              alerts_enabled = $10,
              updated_by = $11,
              updated_at = $12::timestamptz,
              title = $13,
              alert_days = $14::int[]
        where id = $1 and owner_id = $11
        returning ${DOCUMENT_SUMMARY_RETURNING}`,
      [
        id,
        categoryKey,
        subject,
        issuer,
        issuedOn,
        expiresOn,
        last4,
        state,
        renewedAt,
        finalAlerts,
        actor,
        nowIso,
        title,
        alertDays,
      ],
    );
    if (!updated.rows[0]) throw new DocumentsDomainError("not_found", "Document not found");
    const saved = toSummary(updated.rows[0]!);
    if (hasNumber) {
      if (normalizedNumber === null) {
        await db.query("delete from module_papers.paper_numbers where document_id = $1", [id]);
      } else {
        await db.query(
          `insert into module_papers.paper_numbers
             (document_id, number, created_at, updated_at)
           values ($1, $2, $3::timestamptz, $3::timestamptz)
           on conflict (document_id) do update
             set number = excluded.number, updated_at = excluded.updated_at`,
          [id, normalizedNumber, nowIso],
        );
      }
    }
    if (pushExpiry && expiresOn !== null) {
      await pushExpiryUpdateBestEffort(
        deps,
        db,
        actor,
        {
          id,
          category_key: categoryKey,
          expires_on: expiresOn,
          alerts_enabled: true,
          alert_days: alertDays,
        },
        expiresOn,
        now,
      );
    }
    const link = await selectLinkByRecordId(db, id);
    return { document: saved, event_link: linkViewFor(saved, link, available) };
  });
}

/** `POST /papers/{id}/event`: turns the switch on (or regenerates a dismissed link). */
export async function enableDocumentAlerts(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
  options: { locale?: string | null; alert_days?: number[] } = {},
): Promise<DocumentWriteResult> {
  return updateDocument(deps, actorId, documentId, {
    alerts_enabled: true,
    ...(options.alert_days ? { alert_days: options.alert_days } : {}),
    locale: options.locale,
  });
}

/** `DELETE /papers/{id}/event`: calls `remove`, then clears link and switch. */
export async function disableDocumentAlerts(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<DocumentWriteResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const now = nowOf(deps);
  const nowIso = now.toISOString();
  return run(deps, async (db) => {
    const current = await lockOwnedSummary(db, id, actor);
    const port = await resolveDocumentEventPort(deps, db, actor);
    const available = await portIsAvailable(port);
    try {
      if (!available) throw new EventLinkError("unavailable");
      await port.remove(documentEventSource(id));
    } catch {
      throw new DocumentsDomainError(
        "event_link_sync_failed",
        "the linked event could not be removed",
      );
    }
    await deleteLinkByRecordId(db, id);
    const updated = await db.query(
      `update module_papers.papers
          set alerts_enabled = false, updated_by = $2, updated_at = $3::timestamptz
        where id = $1
        returning ${DOCUMENT_SUMMARY_RETURNING}`,
      [id, actor, nowIso],
    );
    if (!updated.rows[0]) throw new DocumentsDomainError("not_found", "Document not found");
    const saved = toSummary(updated.rows[0]!);
    return { document: saved, event_link: linkViewFor(saved, null, available) };
  });
}

export interface DeleteDocumentResult {
  id: string;
  /** True when the bridge was unavailable and the event removal stays pending. */
  pending_removal: boolean;
}

/**
 * Deletes a document. With a link and the port available, `remove` runs
 * before the delete and a failure keeps both; with the bridge unavailable the
 * delete proceeds and the link survives as a pending removal (`removal_requested_at`,
 * `document_id` null) drained on the next read when the port returns.
 */
export async function deleteDocument(
  deps: DocumentsDeps,
  actorId: string | null,
  documentId: string,
): Promise<DeleteDocumentResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(documentId, "document id");
  const now = nowOf(deps);
  const nowIso = now.toISOString();
  return run(deps, async (db) => {
    await lockOwnedSummary(db, id, actor);
    const link = await selectLinkByRecordId(db, id, true);
    let pendingRemoval = false;
    if (link !== null) {
      const port = await resolveDocumentEventPort(deps, db, actor);
      const available = await portIsAvailable(port);
      if (available) {
        try {
          await port.remove(documentEventSource(id));
        } catch {
          throw new DocumentsDomainError(
            "event_link_sync_failed",
            "the linked event could not be removed before deleting the document",
          );
        }
        await deleteLinkByRecordId(db, id);
      } else {
        pendingRemoval = true;
        await db.query(
          `update module_papers.paper_event_links
              set removal_requested_at = coalesce(removal_requested_at, $2::timestamptz),
                  last_error = $3,
                  updated_at = $2::timestamptz
            where id = $1`,
          [link.id, nowIso, "unavailable"],
        );
      }
    }
    await db.query("delete from module_papers.papers where id = $1", [id]);
    return { id, pending_removal: pendingRemoval };
  });
}
