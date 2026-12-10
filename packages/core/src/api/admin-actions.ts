/**
 * Administration audit: one row per administration write, closed with its outcome.
 *
 * The port is the same for the panel, the Android app and `/mcp/admin` because
 * the audit belongs to the domain, not to a door. It knows how to `claim` a
 * row and how to `complete` it and nothing else: no scope, no role, no
 * use-case rule lives here.
 *
 * Protocol:
 *
 * 1. `claim` inserts the row (`pending`, or `previewed` for an irreversible
 *    action) and returns its id. The primary key makes a repeated claim with
 *    the same id fail instead of recording the same action twice.
 * 2. The caller runs the use case.
 * 3. `complete` transitions the caller's own unresolved row to its outcome.
 *    A second completion is refused, so an outcome is written once.
 *
 * A retry with the same `Idempotency-Key` never reaches `claim` again: it is
 * replayed by `withIdempotency` (api/idempotency.ts) from `api_idempotency`,
 * which is the layer that owns retry identity. This table owns the trail.
 */

import type { QueryClient } from "./rate-limit-storage";

export type AdminActorKind = "session" | "service" | "delegated" | "oauth";
export type AdminActorRole = "admin" | "super_admin";
export type AdminActionVia = "panel" | "app" | "api" | "mcp";

/** An unresolved row is either a preview awaiting confirmation or a write in flight. */
export type AdminActionState = "previewed" | "pending";
export type AdminActionOutcome = AdminActionState | "succeeded" | "failed" | "denied" | "expired";
/** Outcomes that close a row and therefore set `completed_at`. */
export type AdminActionResolution = Exclude<AdminActionOutcome, AdminActionState>;

export interface AdminActionInput {
  actorKind: AdminActorKind;
  /** The user id or key id, never the token or the secret. */
  actorId: string;
  actorRole?: AdminActorRole | null;
  /** Stable `<resource>.<verb>` code, e.g. `invitation.create`. */
  action: string;
  moduleKey?: string | null;
  targetKind?: string | null;
  targetId?: string | null;
  /** sha256 hex of the canonical payload: the same `fingerprintOf` as idempotency. */
  payloadHash: string;
  via: AdminActionVia;
  requestId: string;
}

export interface AdminActionClaimOptions {
  /**
   * Stable id for a claim that may be repeated. Two claims with the same id
   * resolve to one row (`already_claimed`), so a caller that can retry the
   * same logical action cannot double-record it. Omit it and the database
   * assigns one.
   */
  id?: string;
  /** `pending` (default) while the write runs; `previewed` for an irreversible one. */
  state?: AdminActionState;
}

export type AdminActionClaim =
  | { status: "claimed"; id: string }
  | { status: "already_claimed"; id: string };

export interface AdminActionCompletion {
  /** The target created by the write, when it did not exist at claim time. */
  targetId?: string | null;
  /** Stable error code for `failed` or `denied`. */
  errorCode?: string | null;
}

/** Storage port; `claim` and `complete` are the only operations the doors need. */
export interface AdminActionStore {
  claim(input: AdminActionInput, options?: AdminActionClaimOptions): Promise<AdminActionClaim>;
  /** Resolves the row only if it is still `pending`/`previewed`; `false` otherwise. */
  complete(
    id: string,
    outcome: AdminActionResolution,
    completion?: AdminActionCompletion,
  ): Promise<boolean>;
}

/** Rows past this window are pruned by the next claim; unresolved rows are kept. */
export const ADMIN_ACTION_RETENTION_DAYS = 365;

const CLAIM_SQL = `
  INSERT INTO public.admin_actions
    (id, actor_kind, actor_id, actor_role, action, module_key, target_kind, target_id,
     payload_hash, via, request_id, outcome)
  VALUES (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
  ON CONFLICT (id) DO NOTHING
  RETURNING id
`;

const READ_ID_SQL = `SELECT id FROM public.admin_actions WHERE id = $1::uuid`;

const COMPLETE_SQL = `
  UPDATE public.admin_actions
     SET outcome = $2,
         target_id = coalesce($3, target_id),
         error_code = $4,
         completed_at = now()
   WHERE id = $1::uuid
     AND outcome IN ('previewed', 'pending')
  RETURNING id
`;

const PRUNE_SQL = `
  DELETE FROM public.admin_actions
   WHERE outcome NOT IN ('previewed', 'pending')
     AND created_at < now() - make_interval(days => $1)
`;

/**
 * Postgres adapter over `public.admin_actions`. Every method is at most two
 * statements, so it runs over the door's pool without holding a connection
 * across the use case. A successful claim prunes the rows past retention, the
 * same opportunistic pattern `api_idempotency` uses.
 */
export function createPostgresAdminActionStore(client: QueryClient): AdminActionStore {
  return {
    async claim(input, options = {}) {
      const { rows } = await client.query(CLAIM_SQL, [
        options.id ?? null,
        input.actorKind,
        input.actorId,
        input.actorRole ?? null,
        input.action,
        input.moduleKey ?? null,
        input.targetKind ?? null,
        input.targetId ?? null,
        input.payloadHash,
        input.via,
        input.requestId,
        options.state ?? "pending",
      ]);

      if (!rows[0]) {
        // Only a caller-supplied id can conflict; every generated uuid is new.
        const existing = await client.query(READ_ID_SQL, [options.id]);
        const row = existing.rows[0];
        if (!row) throw new Error("admin_actions claim conflicted without a row");
        return { status: "already_claimed", id: String(row.id) };
      }

      await prune(client);
      return { status: "claimed", id: String(rows[0].id) };
    },

    async complete(id, outcome, completion = {}) {
      const { rows } = await client.query(COMPLETE_SQL, [
        id,
        outcome,
        completion.targetId ?? null,
        completion.errorCode ?? null,
      ]);
      return rows.length > 0;
    },
  };
}

async function prune(client: QueryClient): Promise<void> {
  await client.query(PRUNE_SQL, [ADMIN_ACTION_RETENTION_DAYS]);
}

/** A stored row, as the in-memory store keeps it. */
export interface InMemoryAdminActionRow extends AdminActionInput {
  id: string;
  outcome: AdminActionOutcome;
  errorCode: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

export interface InMemoryAdminActionStore extends AdminActionStore {
  /** Test read side: the rows as they stand, never exposed by the port. */
  rows(): InMemoryAdminActionRow[];
}

/**
 * In-memory implementation for tests and for callers that must not touch
 * Postgres. It keeps the same contract: a repeated id is `already_claimed`,
 * and only an unresolved row can be completed. It does not prune; retention is
 * a database concern.
 */
export function createInMemoryAdminActionStore(
  options: { now?: () => Date } = {},
): InMemoryAdminActionStore {
  const now = options.now ?? (() => new Date());
  const stored = new Map<string, InMemoryAdminActionRow>();
  let sequence = 0;

  function generatedId(): string {
    sequence += 1;
    return `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`;
  }

  return {
    async claim(input, claimOptions = {}) {
      const id = claimOptions.id ?? generatedId();
      if (stored.has(id)) return { status: "already_claimed", id };
      stored.set(id, {
        ...input,
        id,
        outcome: claimOptions.state ?? "pending",
        errorCode: null,
        createdAt: now(),
        completedAt: null,
      });
      return { status: "claimed", id };
    },

    async complete(id, outcome, completion = {}) {
      const row = stored.get(id);
      if (!row || (row.outcome !== "pending" && row.outcome !== "previewed")) return false;
      row.outcome = outcome;
      row.completedAt = now();
      if (completion.targetId !== undefined) row.targetId = completion.targetId;
      if (completion.errorCode !== undefined) row.errorCode = completion.errorCode;
      return true;
    },

    rows() {
      return [...stored.values()];
    },
  };
}
