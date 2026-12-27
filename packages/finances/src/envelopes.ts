import { DomainError } from "@027apps/core/errors.js";
import {
  createPostgresIdempotencyStore,
  parseIdempotencyKey,
  withIdempotency,
  type IdempotencyStore,
} from "@027apps/core/api/idempotency.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinancesDeps } from "./members.js";

/**
 * Report envelopes administration (spec §4.2, §11.1): list, create and edit
 * the free grouping pots of a shared account. Any active member reads; an
 * `owner` or `member` writes and a `viewer` only reads. Past movements keep
 * their `envelope_id`; renaming or recolouring an envelope never rewrites them.
 */

export const ENVELOPE_COLOR_SLOTS = [
  "teal",
  "indigo",
  "violet",
  "amber",
  "rose",
  "emerald",
  "sky",
  "slate",
] as const;

export type EnvelopeColorSlot = (typeof ENVELOPE_COLOR_SLOTS)[number];

export interface EnvelopeView {
  id: string;
  account_id: string;
  name: string;
  color_slot: EnvelopeColorSlot;
}

export interface CreateEnvelopeInput {
  account_id: string;
  name: string;
  color_slot?: EnvelopeColorSlot;
}

export interface UpdateEnvelopeInput {
  id: string;
  name?: string;
  color_slot?: EnvelopeColorSlot;
}

export interface EnvelopeWriteOptions {
  idempotencyKey?: string | null;
}

export interface EnvelopeAdminDeps extends FinancesDeps {
  idempotencyStore?: IdempotencyStore;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireId(value: string, name: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new DomainError("validation_failed", `invalid ${name}`);
  }
  return value;
}

function requireName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (name.length < 1 || name.length > 60) {
    throw new DomainError("validation_failed", "name must be 1..60 characters");
  }
  return name;
}

function requireColorSlot(value: unknown): EnvelopeColorSlot {
  if (typeof value !== "string" || !(ENVELOPE_COLOR_SLOTS as readonly string[]).includes(value)) {
    throw new DomainError("validation_failed", "invalid color_slot");
  }
  return value as EnvelopeColorSlot;
}

function run<T>(deps: FinancesDeps, fn: (db: QueryClient) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

function nowIso(deps: FinancesDeps): string {
  return (deps.now?.() ?? new Date()).toISOString();
}

function envelopeFromRow(row: Record<string, unknown>): EnvelopeView {
  const slot = String(row.color_slot ?? "teal");
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    name: String(row.name),
    color_slot: (ENVELOPE_COLOR_SLOTS as readonly string[]).includes(slot)
      ? (slot as EnvelopeColorSlot)
      : "teal",
  };
}

async function assertMembership(
  db: QueryClient,
  userId: string,
  accountId: string,
): Promise<void> {
  const { rows } = await db.query(
    `select 1 from module_finances.members
      where account_id = $1 and user_id = $2 and state = 'active'`,
    [accountId, userId],
  );
  if (!rows[0]) throw new DomainError("not_found");
}

async function idempotent<T>(
  deps: EnvelopeAdminDeps,
  actorId: string,
  endpoint: string,
  options: EnvelopeWriteOptions,
  payload: unknown,
  write: () => Promise<T>,
): Promise<T> {
  const key = parseIdempotencyKey(options.idempotencyKey);
  if (!key) return write();
  const store = deps.idempotencyStore ?? createPostgresIdempotencyStore(deps.db);
  return withIdempotency(
    store,
    { callerKind: "delegated", callerId: actorId, endpoint, key },
    payload,
    write,
  );
}

function duplicateEnvelopeError(): DomainError {
  return new DomainError("conflict", "An envelope with that name already exists", {
    reason: "duplicate_envelope",
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

/** Active envelopes of one shared account visible through active membership. */
export async function listEnvelopes(
  deps: FinancesDeps,
  userId: string,
  rawAccountId: string,
): Promise<EnvelopeView[]> {
  const normalizedUser = requireId(userId, "user id");
  const accountId = requireId(rawAccountId, "account id");
  await assertMembership(deps.db, normalizedUser, accountId);
  const { rows } = await deps.db.query(
    `select id, account_id, name, color_slot
       from module_finances.envelopes
      where account_id = $1 and archived_at is null
      order by name asc, id asc`,
    [accountId],
  );
  return rows.map(envelopeFromRow);
}

async function saveCreateEnvelope(
  deps: EnvelopeAdminDeps,
  actorId: string,
  input: CreateEnvelopeInput,
): Promise<EnvelopeView> {
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `select a.id, a.archived_at, m.role
         from module_finances.accounts a
         join module_finances.members m
           on m.account_id = a.id
          and m.user_id = $2
          and m.state = 'active'
        where a.id = $1`,
      [input.account_id, actorId],
    );
    const account = rows[0];
    if (!account) throw new DomainError("not_found");
    if (String(account.role) === "viewer") throw new DomainError("forbidden");
    if (account.archived_at !== null && account.archived_at !== undefined) {
      throw new DomainError("conflict", "The account is archived", { reason: "account_archived" });
    }
    const now = nowIso(deps);
    try {
      const inserted = await db.query(
        `insert into module_finances.envelopes
           (account_id, name, color_slot, created_by, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $5)
         returning id, account_id, name, color_slot`,
        [input.account_id, input.name, input.color_slot ?? "teal", actorId, now],
      );
      if (!inserted.rows[0]) throw new DomainError("internal");
      return envelopeFromRow(inserted.rows[0]);
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateEnvelopeError();
      throw error;
    }
  });
}

/** Creates an envelope in an active shared account (owner or member). */
export async function createEnvelope(
  deps: EnvelopeAdminDeps,
  actorId: string,
  input: CreateEnvelopeInput,
  options: EnvelopeWriteOptions = {},
): Promise<EnvelopeView> {
  const normalizedActor = requireId(actorId, "user id");
  const accountId = requireId(input.account_id, "account id");
  const name = requireName(input.name);
  const colorSlot =
    input.color_slot === undefined ? "teal" : requireColorSlot(input.color_slot);
  const payload = { account_id: accountId, name, color_slot: colorSlot };
  return idempotent(deps, normalizedActor, "finances/envelopes", options, payload, () =>
    saveCreateEnvelope(deps, normalizedActor, {
      account_id: accountId,
      name,
      color_slot: colorSlot,
    }),
  );
}

async function saveUpdateEnvelope(
  deps: EnvelopeAdminDeps,
  actorId: string,
  input: { id: string; name?: string; color_slot?: EnvelopeColorSlot },
): Promise<EnvelopeView> {
  return run(deps, async (db) => {
    const { rows } = await db.query(
      `select e.id, e.account_id, e.name, e.color_slot, e.archived_at,
              a.archived_at as account_archived_at, m.role
         from module_finances.envelopes e
         join module_finances.accounts a on a.id = e.account_id
         join module_finances.members m
           on m.account_id = a.id
          and m.user_id = $2
          and m.state = 'active'
        where e.id = $1
        for update of e`,
      [input.id, actorId],
    );
    const row = rows[0];
    if (!row) throw new DomainError("not_found");
    if (row.archived_at !== null && row.archived_at !== undefined) {
      throw new DomainError("not_found");
    }
    if (String(row.role) === "viewer") throw new DomainError("forbidden");
    if (row.account_archived_at !== null && row.account_archived_at !== undefined) {
      throw new DomainError("conflict", "The account is archived", { reason: "account_archived" });
    }
    const current = envelopeFromRow(row);
    const nextName = input.name ?? current.name;
    const nextColor = input.color_slot ?? current.color_slot;
    if (nextName === current.name && nextColor === current.color_slot) {
      return current;
    }
    const now = nowIso(deps);
    try {
      const updated = await db.query(
        `update module_finances.envelopes
            set name = $3, color_slot = $4, updated_at = $5
          where id = $1 and account_id = $2
          returning id, account_id, name, color_slot`,
        [input.id, current.account_id, nextName, nextColor, now],
      );
      if (!updated.rows[0]) throw new DomainError("not_found");
      return envelopeFromRow(updated.rows[0]);
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateEnvelopeError();
      throw error;
    }
  });
}

/** Edits an envelope's name and/or colour (owner or member). */
export async function updateEnvelope(
  deps: EnvelopeAdminDeps,
  actorId: string,
  input: UpdateEnvelopeInput,
  options: EnvelopeWriteOptions = {},
): Promise<EnvelopeView> {
  const normalizedActor = requireId(actorId, "user id");
  const id = requireId(input.id, "envelope id");
  const name = input.name === undefined ? undefined : requireName(input.name);
  const colorSlot =
    input.color_slot === undefined ? undefined : requireColorSlot(input.color_slot);
  if (name === undefined && colorSlot === undefined) {
    throw new DomainError("validation_failed", "At least one envelope field is required");
  }
  const payload = { id, ...(name !== undefined ? { name } : {}), ...(colorSlot !== undefined ? { color_slot: colorSlot } : {}) };
  return idempotent(deps, normalizedActor, `finances/envelopes/${id}`, options, payload, () =>
    saveUpdateEnvelope(deps, normalizedActor, {
      id,
      ...(name !== undefined ? { name } : {}),
      ...(colorSlot !== undefined ? { color_slot: colorSlot } : {}),
    }),
  );
}
