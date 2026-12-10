/**
 * Idempotency: one write, one answer, however many times the client retries.
 *
 * The contract is the one `docs/api/README.md` §7 states for REST and the module
 * tables already implement (`module_todo.todo_idempotency`, OweNo's movements):
 * a key is scoped to the caller and the endpoint, the same key with the same
 * payload replays the stored answer, a different payload is a `conflict`, and a
 * retry that arrives while the first one is still running waits or is told to
 * retry later. This module is the shared Core implementation of that contract;
 * the table it writes (`public.api_idempotency`) is server-internal.
 *
 * Protocol without a session lock, so it works on a pooled connection:
 *
 * 1. `claim` inserts a `pending` row. The primary key makes exactly one caller
 *    win; the losers read the winner's row.
 * 2. The winner runs the write and `complete`s the row with the answer.
 * 3. A loser whose key is `completed` replays; a loser that finds a live
 *    `pending` row gets `conflict` (`in_flight`); a `pending` row left by a
 *    crashed process is taken over once it is older than the stale window.
 */

import { createHash } from "node:crypto";
import { DomainError } from "../errors";
import type { QueryClient } from "./rate-limit-storage";

/** The caller and endpoint a key belongs to; a key never spans either. */
export interface IdempotencyScope {
  /** `service` for an instance key, `delegated` for a user's key. */
  callerKind: "service" | "delegated";
  /** The key id (service) or the user id (delegated), never the token. */
  callerId: string;
  /** Stable identity of the operation, e.g. `mcp/notnow/notnow_create_task`. */
  endpoint: string;
  /** The client-supplied key, already trimmed and bounded. */
  key: string;
}

export type IdempotencyClaim =
  | { status: "claimed" }
  | { status: "replay"; response: unknown }
  | { status: "conflict"; reason: IdempotencyConflict };

export type IdempotencyConflict = "payload_mismatch" | "endpoint_mismatch" | "in_flight";

/**
 * Storage port. `claim` must be atomic: parallel callers with the same scope
 * and key cannot all win, and only the winner runs the write.
 */
export interface IdempotencyStore {
  claim(scope: IdempotencyScope, fingerprint: string): Promise<IdempotencyClaim>;
  /** Stores the answer of the claim that won; no-op for any other fingerprint. */
  complete(scope: IdempotencyScope, fingerprint: string, response: unknown): Promise<void>;
  /** Drops a pending claim after its write failed, so a retry may run again. */
  release(scope: IdempotencyScope, fingerprint: string): Promise<void>;
}

/** Longest key the store accepts; anything longer is a client bug, not a key. */
export const IDEMPOTENCY_KEY_MAX = 200;

/**
 * `null` when the client sent no key (the write is not retry-safe, which is
 * allowed), the trimmed key otherwise. An oversized key fails before the SQL
 * does, with the same envelope a REST route returns.
 */
export function parseIdempotencyKey(raw: string | null | undefined): string | null {
  const key = raw?.trim() ?? "";
  if (key === "") return null;
  if (key.length > IDEMPOTENCY_KEY_MAX) {
    throw new DomainError("validation_failed", `Idempotency-Key must be at most ${IDEMPOTENCY_KEY_MAX} characters`);
  }
  return key;
}

/**
 * Runs `run` at most once per scope and key. A replay returns the stored answer;
 * a reused key with another payload or for another endpoint is a `conflict`
 * before the write runs. A failed write releases its claim, so the retry can
 * try again instead of replaying a failure.
 */
export async function withIdempotency<T>(
  store: IdempotencyStore,
  scope: IdempotencyScope,
  payload: unknown,
  run: () => Promise<T>,
): Promise<T> {
  const fingerprint = fingerprintOf(payload);
  const claim = await store.claim(scope, fingerprint);
  if (claim.status === "replay") return claim.response as T;
  if (claim.status === "conflict") {
    throw new DomainError("conflict", conflictMessage(claim.reason), {
      idempotency: claim.reason,
    });
  }
  try {
    const result = await run();
    await store.complete(scope, fingerprint, result);
    return result;
  } catch (error) {
    await store.release(scope, fingerprint);
    throw error;
  }
}

function conflictMessage(reason: IdempotencyConflict): string {
  switch (reason) {
    case "payload_mismatch":
      return "That Idempotency-Key was already used with a different payload";
    case "endpoint_mismatch":
      return "That Idempotency-Key was already used for another operation";
    case "in_flight":
      return "That Idempotency-Key is still being processed";
  }
}

/** SHA-256 over a key-sorted JSON projection: equal payloads, equal fingerprint. */
export function fingerprintOf(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function canonicalJson(value: unknown): string {
  const sorted = sortKeys(value);
  return sorted === undefined ? "null" : JSON.stringify(sorted);
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) output[key] = sortKeys(source[key]);
    return output;
  }
  return value;
}

const CLAIM_SQL = `
  INSERT INTO public.api_idempotency (caller_kind, caller_id, key, endpoint, request_hash, status)
  VALUES ($1, $2, $3, $4, $5, 'pending')
  ON CONFLICT (caller_kind, caller_id, key) DO NOTHING
  RETURNING key
`;

const READ_SQL = `
  SELECT endpoint, request_hash, status, response, created_at
    FROM public.api_idempotency
   WHERE caller_kind = $1 AND caller_id = $2 AND key = $3
`;

/**
 * Takes over a `pending` row whose process died mid-write. Only a row older
 * than the stale window can be taken: a live request still owns its claim.
 */
const TAKEOVER_SQL = `
  UPDATE public.api_idempotency
     SET request_hash = $4, status = 'pending', response = NULL, created_at = now()
   WHERE caller_kind = $1 AND caller_id = $2 AND key = $3
     AND status = 'pending'
     AND created_at < now() - make_interval(secs => $5)
  RETURNING key
`;

const COMPLETE_SQL = `
  UPDATE public.api_idempotency
     SET status = 'completed', response = $5::jsonb
   WHERE caller_kind = $1 AND caller_id = $2 AND key = $3
     AND request_hash = $4 AND status = 'pending'
`;

const RELEASE_SQL = `
  DELETE FROM public.api_idempotency
   WHERE caller_kind = $1 AND caller_id = $2 AND key = $3
     AND request_hash = $4 AND status = 'pending'
`;

/** A crashed claim older than this no longer blocks a retry. */
const STALE_CLAIM_SECONDS = 60;
/** How long a completed answer is kept and replayed. */
const RETENTION_HOURS = 24;

/**
 * Postgres adapter over `public.api_idempotency`. Every method is one statement,
 * so it runs over the door's pool without holding a connection across the write.
 * Each claim also prunes the caller's answers past their 24-hour retention,
 * which keeps the table bounded without a scheduler of its own.
 */
export function createPostgresIdempotencyStore(
  client: QueryClient,
  options: { staleSeconds?: number; retentionHours?: number } = {},
): IdempotencyStore {
  const stale = options.staleSeconds ?? STALE_CLAIM_SECONDS;
  const retention = options.retentionHours ?? RETENTION_HOURS;

  return {
    async claim(scope, fingerprint) {
      // Two passes at most: a row that vanishes between the insert and the read
      // was released by a failed write, so the retry is a legitimate new claim.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const { rows } = await client.query(CLAIM_SQL, [
          scope.callerKind,
          scope.callerId,
          scope.key,
          scope.endpoint,
          fingerprint,
        ]);
        if (rows[0]) {
          await prune(client, scope, retention);
          return { status: "claimed" };
        }

        const existing = await client.query(READ_SQL, [scope.callerKind, scope.callerId, scope.key]);
        const row = existing.rows[0];
        if (!row) continue;

        if (String(row.endpoint) !== scope.endpoint) {
          return { status: "conflict", reason: "endpoint_mismatch" };
        }
        if (String(row.request_hash) !== fingerprint) {
          return { status: "conflict", reason: "payload_mismatch" };
        }
        if (String(row.status) === "completed") {
          return { status: "replay", response: row.response ?? null };
        }

        const taken = await client.query(TAKEOVER_SQL, [
          scope.callerKind,
          scope.callerId,
          scope.key,
          fingerprint,
          stale,
        ]);
        if (taken.rows[0]) return { status: "claimed" };
        return { status: "conflict", reason: "in_flight" };
      }
      return { status: "conflict", reason: "in_flight" };
    },

    async complete(scope, fingerprint, response) {
      await client.query(COMPLETE_SQL, [
        scope.callerKind,
        scope.callerId,
        scope.key,
        fingerprint,
        JSON.stringify(response ?? null),
      ]);
    },

    async release(scope, fingerprint) {
      await client.query(RELEASE_SQL, [scope.callerKind, scope.callerId, scope.key, fingerprint]);
    },
  };
}

async function prune(client: QueryClient, scope: IdempotencyScope, retentionHours: number): Promise<void> {
  await client.query(
    `DELETE FROM public.api_idempotency
      WHERE caller_kind = $1 AND caller_id = $2
        AND created_at < now() - make_interval(hours => $3)`,
    [scope.callerKind, scope.callerId, retentionHours],
  );
}
