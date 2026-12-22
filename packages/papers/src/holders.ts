import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { DocumentsDomainError } from "./errors";

/**
 * Document holders (spec 2026-12-14 §4.2, §11.1). A holder is the person a
 * document belongs to; it carries its own name and an optional linked user,
 * never a birthdate and never a change to `public.profiles`. Archiving keeps
 * the row and its documents; a holder with documents cannot be deleted
 * (`holder_has_documents`).
 */
export interface HoldersDeps {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
  now?: () => Date;
}

export interface DocumentHolder {
  id: string;
  display_name: string;
  user_id: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentHolderListItem extends DocumentHolder {
  /** Documents of this holder visible to the caller (household or own private). */
  document_count: number;
}

export interface CreateHolderInput {
  display_name: string;
  user_id?: string | null;
}

export interface UpdateHolderInput {
  display_name?: string;
  user_id?: string | null;
  archived?: boolean;
}

export interface DeleteHolderResult {
  id: string;
  deleted: true;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOLDER_COLUMNS = `id, display_name, user_id, archived_at, created_by, created_at, updated_at`;

function hasOwn<T extends object>(value: T, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function requireUuid(value: string, field: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DocumentsDomainError("validation_failed", `invalid ${field}`);
  }
  return value;
}

function requireActor(actorId: string | null): string | null {
  return actorId === null || actorId === undefined ? null : requireUuid(actorId, "actor id");
}

function nowOf(deps: HoldersDeps): Date {
  return deps.now?.() ?? new Date();
}

function run<T>(deps: HoldersDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function normalizeDisplayName(value: unknown): string {
  if (typeof value !== "string") {
    throw new DocumentsDomainError("validation_failed", "display_name must be a string", {
      field: "display_name",
    });
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    throw new DocumentsDomainError(
      "validation_failed",
      "display_name must be between 1 and 80 characters",
      { field: "display_name" },
    );
  }
  return trimmed;
}

function optionalUserId(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DocumentsDomainError("validation_failed", "user_id must be a uuid", {
      field: "user_id",
    });
  }
  return value;
}

function toHolder(row: Record<string, unknown>): DocumentHolder {
  return {
    id: String(row.id),
    display_name: String(row.display_name),
    user_id: nullableText(row.user_id),
    archived_at: toIso(row.archived_at),
    created_by: nullableText(row.created_by),
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

function toHolderListItem(row: Record<string, unknown>): DocumentHolderListItem {
  const count = Number(row.document_count ?? 0);
  return { ...toHolder(row), document_count: Number.isFinite(count) ? count : 0 };
}

function pgErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

function holderWriteError(error: unknown): never {
  const code = pgErrorCode(error);
  if (code === "23505") {
    throw new DocumentsDomainError("conflict", "an active holder with that name already exists");
  }
  if (code === "23503") {
    throw new DocumentsDomainError(
      "validation_failed",
      "user_id does not refer to an existing profile",
      { field: "user_id" },
    );
  }
  throw error;
}

/**
 * Holders with their visible document count, active first and ordered by name.
 * A private document of another user is not counted for this caller.
 */
export async function listHolders(
  deps: HoldersDeps,
  actorId: string | null,
): Promise<DocumentHolderListItem[]> {
  const actor = requireActor(actorId);
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `select h.id, h.display_name, h.user_id, h.archived_at, h.created_by,
              h.created_at, h.updated_at,
              count(d.id) filter (
                where d.visibility = 'household' or h.user_id = $1
              )::int as document_count
         from module_papers.paper_holders h
         left join module_papers.papers d on d.holder_id = h.id
        group by h.id
        order by (h.archived_at is not null) asc, lower(btrim(h.display_name)) asc, h.id asc`,
      [actor],
    );
    return rows.map(toHolderListItem);
  });
}

/** Creates a holder; a duplicate active name is a `conflict`. */
export async function createHolder(
  deps: HoldersDeps,
  actorId: string | null,
  input: CreateHolderInput,
): Promise<DocumentHolder> {
  const actor = requireActor(actorId);
  const displayName = normalizeDisplayName(input?.display_name);
  const userId = optionalUserId(input?.user_id);
  const now = nowOf(deps).toISOString();
  return run(deps, async (db) => {
    try {
      const { rows } = await db.query(
        `insert into module_papers.paper_holders
           (display_name, user_id, created_by, created_at, updated_at)
         values ($1, $2, $3, $4::timestamptz, $4::timestamptz)
         returning ${HOLDER_COLUMNS}`,
        [displayName, userId, actor, now],
      );
      return toHolder(rows[0]!);
    } catch (error) {
      holderWriteError(error);
    }
  });
}

/**
 * Renames a holder, links or unlinks its user and archives or unarchives it.
 * Changing the linked user while the holder still owns a `private` document
 * is refused with `private_requires_holder_user`: a private document must stay
 * visible only to the same user, never transferred by relinking the holder.
 */
export async function updateHolder(
  deps: HoldersDeps,
  actorId: string | null,
  holderId: string,
  input: UpdateHolderInput,
): Promise<DocumentHolder> {
  const actor = requireActor(actorId);
  const id = requireUuid(holderId, "holder id");
  const hasName = hasOwn(input, "display_name");
  const hasUser = hasOwn(input, "user_id");
  const hasArchived = hasOwn(input, "archived");
  if (!hasName && !hasUser && !hasArchived) {
    throw new DocumentsDomainError(
      "validation_failed",
      "at least one of display_name, user_id or archived is required",
    );
  }
  const displayName = hasName ? normalizeDisplayName(input.display_name) : null;
  const userId = hasUser ? optionalUserId(input.user_id) : undefined;
  if (hasArchived && typeof input.archived !== "boolean") {
    throw new DocumentsDomainError("validation_failed", "archived must be a boolean", {
      field: "archived",
    });
  }
  const now = nowOf(deps).toISOString();
  return run(deps, async (db) => {
    const { rows: existing } = await db.query(
      `select ${HOLDER_COLUMNS}
         from module_papers.paper_holders
        where id = $1
        for update`,
      [id],
    );
    if (!existing[0]) throw new DocumentsDomainError("not_found", "Holder not found");
    const current = toHolder(existing[0]);
    if (hasUser && userId !== current.user_id) {
      const { rows: privateDocs } = await db.query(
        `select 1
           from module_papers.papers
          where holder_id = $1 and visibility = 'private'
          limit 1`,
        [id],
      );
      if (privateDocs[0]) {
        throw new DocumentsDomainError(
          "private_requires_holder_user",
          "a holder with private documents must stay linked to the same user",
        );
      }
    }
    const nextName = displayName ?? current.display_name;
    const nextUserId = userId === undefined ? current.user_id : userId;
    let nextArchivedAt = current.archived_at;
    if (hasArchived) {
      nextArchivedAt = input.archived ? (current.archived_at ?? now) : null;
    }
    try {
      const { rows } = await db.query(
        `update module_papers.paper_holders
            set display_name = $2,
                user_id = $3,
                archived_at = $4::timestamptz,
                updated_at = $5::timestamptz
          where id = $1
          returning ${HOLDER_COLUMNS}`,
        [id, nextName, nextUserId, nextArchivedAt, now],
      );
      return toHolder(rows[0]!);
    } catch (error) {
      holderWriteError(error);
    }
  });
}

/**
 * Deletes a holder that has no documents. A holder with any document is
 * refused with `holder_has_documents`: archive it instead.
 */
export async function deleteHolder(
  deps: HoldersDeps,
  actorId: string | null,
  holderId: string,
): Promise<DeleteHolderResult> {
  const actor = requireActor(actorId);
  const id = requireUuid(holderId, "holder id");
  return run(deps, async (db) => {
    const { rows: existing } = await db.query(
      `select id
         from module_papers.paper_holders
        where id = $1
        for update`,
      [id],
    );
    if (!existing[0]) throw new DocumentsDomainError("not_found", "Holder not found");
    const { rows: counts } = await db.query(
      `select count(*)::int as total
         from module_papers.papers
        where holder_id = $1`,
      [id],
    );
    if (Number(counts[0]?.total ?? 0) > 0) {
      throw new DocumentsDomainError(
        "holder_has_documents",
        "a holder with documents cannot be deleted; archive it instead",
      );
    }
    try {
      await db.query("delete from module_papers.paper_holders where id = $1", [id]);
    } catch (error) {
      if (pgErrorCode(error) === "23503") {
        throw new DocumentsDomainError(
          "holder_has_documents",
          "a holder with documents cannot be deleted; archive it instead",
        );
      }
      throw error;
    }
    return { id, deleted: true };
  });
}
