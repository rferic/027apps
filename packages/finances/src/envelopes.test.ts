import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { IdempotencyScope, IdempotencyStore } from "@027apps/core/api/idempotency.js";
import { ENVELOPE_COLOR_SLOTS, createEnvelope, listEnvelopes, updateEnvelope } from "./envelopes";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const NOW = new Date("2026-12-16T10:00:00.000Z");

function envelopeRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: ENVELOPE,
    account_id: ACCOUNT,
    name: "Coche",
    color_slot: "teal",
    archived_at: null,
    created_by: USER,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function duplicateError(): Error & { code: string } {
  return Object.assign(new Error("duplicate key"), { code: "23505" });
}

function fakeDb(options: {
  envelopes?: Record<string, unknown>[];
  envelope?: Record<string, unknown> | null;
  role?: string | null;
  archived?: boolean;
  archivedEnvelope?: boolean;
  duplicate?: boolean;
  membership?: boolean;
  updated?: Record<string, unknown>;
} = {}): { db: QueryClient; statements: { sql: string; params: unknown[] }[] } {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("select 1 from module_finances.members")) {
        return { rows: options.membership === false ? [] : [{ "?column?": 1 }] };
      }
      if (sql.includes("select a.id, a.archived_at, m.role")) {
        if (options.role === null) return { rows: [] };
        return {
          rows: [
            {
              id: ACCOUNT,
              archived_at: options.archived ? "2026-12-02T10:00:00.000Z" : null,
              role: options.role ?? "owner",
            },
          ],
        };
      }
      if (sql.includes("from module_finances.envelopes e")) {
        if (options.envelope === null) return { rows: [] };
        const row =
          options.envelope ??
          envelopeRow({
            role: options.role ?? "owner",
            account_archived_at: options.archived ? "2026-12-02T10:00:00.000Z" : null,
            archived_at: options.archivedEnvelope ? "2026-12-02T10:00:00.000Z" : null,
          });
        return { rows: [row] };
      }
      if (sql.includes("from module_finances.envelopes")) {
        return { rows: options.envelopes ?? [envelopeRow({ color_slot: "teal" })] };
      }
      if (sql.includes("insert into module_finances.envelopes")) {
        if (options.duplicate) throw duplicateError();
        const row =
          options.envelope ??
          envelopeRow({
            name: params[1],
            color_slot: params[2],
            created_by: params[3],
            created_at: params[4],
            updated_at: params[4],
          });
        return { rows: [row] };
      }
      if (sql.includes("update module_finances.envelopes")) {
        if (options.duplicate) throw duplicateError();
        const row =
          options.updated ??
          envelopeRow({
            name: params[2],
            color_slot: params[3],
            updated_at: params[4],
          });
        return { rows: [row] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { db, statements };
}

async function domainError(run: () => Promise<unknown>): Promise<DomainError> {
  return run().then(
    () => {
      throw new Error("expected a DomainError");
    },
    (error: unknown) => {
      if (error instanceof DomainError) return error;
      throw error;
    },
  );
}

function recordingIdempotencyStore(seen: IdempotencyScope[]): IdempotencyStore {
  return {
    async claim(scope) {
      seen.push(scope);
      return { status: "claimed" };
    },
    async complete() {},
    async release() {},
  };
}

describe("envelopes administration", () => {
  it("lists only the active envelopes of an account visible through membership", async () => {
    const { db, statements } = fakeDb({
      envelopes: [envelopeRow(), envelopeRow({ id: "77777777-7777-4777-8777-888888888888", name: "Casa", color_slot: "rose" })],
    });
    const envelopes = await listEnvelopes({ db }, USER, ACCOUNT);
    expect(envelopes).toEqual([
      { id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" },
      { id: "77777777-7777-4777-8777-888888888888", account_id: ACCOUNT, name: "Casa", color_slot: "rose" },
    ]);
    expect(statements[0]!.sql).toContain("select 1 from module_finances.members");
    expect(statements[1]!.sql).toContain("archived_at is null");
    expect(statements[1]!.params).toEqual([ACCOUNT]);

    const outsider = fakeDb({ membership: false });
    expect((await domainError(() => listEnvelopes({ db: outsider.db }, USER, ACCOUNT))).code).toBe(
      "not_found",
    );
    const malformed = fakeDb();
    expect((await domainError(() => listEnvelopes({ db: malformed.db }, USER, "nope"))).code).toBe(
      "validation_failed",
    );
  });

  it("creates a manual envelope with trimmed name, chosen colour and idempotency scope", async () => {
    const seen: IdempotencyScope[] = [];
    const { db, statements } = fakeDb({
      envelope: envelopeRow({ name: "Coche", color_slot: "amber" }),
    });
    const envelope = await createEnvelope(
      { db, now: () => NOW, idempotencyStore: recordingIdempotencyStore(seen) },
      USER,
      { account_id: ACCOUNT, name: "  Coche ", color_slot: "amber" },
      { idempotencyKey: "k-envelope" },
    );
    expect(envelope).toEqual({ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "amber" });
    expect(seen[0]).toMatchObject({
      callerKind: "delegated",
      callerId: USER,
      endpoint: "finances/envelopes",
      key: "k-envelope",
    });
    const insert = statements.find((entry) => entry.sql.includes("insert into module_finances.envelopes"))!;
    expect(insert.params).toEqual([ACCOUNT, "Coche", "amber", USER, NOW.toISOString()]);

    const defaults = fakeDb({ envelope: envelopeRow({ color_slot: "teal" }) });
    await createEnvelope({ db: defaults.db }, USER, { account_id: ACCOUNT, name: "Coche" });
    const defaultInsert = defaults.statements.find((entry) => entry.sql.includes("insert"))!;
    expect(defaultInsert.params[2]).toBe("teal");
  });

  it("rejects invalid input, viewers, archived accounts and duplicate names", async () => {
    const { db } = fakeDb();
    for (const input of [
      { account_id: ACCOUNT, name: "   " },
      { account_id: ACCOUNT, name: "x".repeat(61) },
      { account_id: ACCOUNT, name: "Coche", color_slot: "cyan" },
      { account_id: "nope", name: "Coche" },
    ]) {
      const error = await domainError(() =>
        createEnvelope({ db }, USER, input as Parameters<typeof createEnvelope>[2]),
      );
      expect(error.code).toBe("validation_failed");
    }

    const viewer = fakeDb({ role: "viewer" });
    expect(
      (await domainError(() => createEnvelope({ db: viewer.db }, USER, { account_id: ACCOUNT, name: "Coche" })))
        .code,
    ).toBe("forbidden");
    const outsider = fakeDb({ role: null });
    expect(
      (await domainError(() => createEnvelope({ db: outsider.db }, USER, { account_id: ACCOUNT, name: "Coche" })))
        .code,
    ).toBe("not_found");
    const archived = fakeDb({ archived: true });
    const archivedError = await domainError(() =>
      createEnvelope({ db: archived.db }, USER, { account_id: ACCOUNT, name: "Coche" }),
    );
    expect(archivedError.code).toBe("conflict");
    expect(archivedError.details).toMatchObject({ reason: "account_archived" });
    const duplicate = fakeDb({ duplicate: true });
    const duplicateError = await domainError(() =>
      createEnvelope({ db: duplicate.db }, USER, { account_id: ACCOUNT, name: "Coche" }),
    );
    expect(duplicateError.code).toBe("conflict");
    expect(duplicateError.details).toMatchObject({ reason: "duplicate_envelope" });
  });

  it("edits name and colour, keeps a no-op unchanged and protects membership", async () => {
    const seen: IdempotencyScope[] = [];
    const { db, statements } = fakeDb({
      updated: envelopeRow({ name: "Casa", color_slot: "rose", updated_at: NOW.toISOString() }),
    });
    const updated = await updateEnvelope(
      { db, now: () => NOW, idempotencyStore: recordingIdempotencyStore(seen) },
      USER,
      { id: ENVELOPE, name: " Casa ", color_slot: "rose" },
      { idempotencyKey: "k-update" },
    );
    expect(updated).toEqual({ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "rose" });
    expect(seen[0]).toMatchObject({
      endpoint: `finances/envelopes/${ENVELOPE}`,
      key: "k-update",
    });
    const update = statements.find((entry) => entry.sql.includes("update module_finances.envelopes"))!;
    expect(update.params).toEqual([ENVELOPE, ACCOUNT, "Casa", "rose", NOW.toISOString()]);

    const same = fakeDb();
    const unchanged = await updateEnvelope({ db: same.db }, USER, {
      id: ENVELOPE,
      name: "Coche",
      color_slot: "teal",
    });
    expect(unchanged).toEqual({ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" });
    expect(same.statements.some((entry) => entry.sql.includes("update module_finances.envelopes"))).toBe(
      false,
    );

    const empty = fakeDb();
    expect(
      (await domainError(() => updateEnvelope({ db: empty.db }, USER, { id: ENVELOPE }))).code,
    ).toBe("validation_failed");
    const badColour = fakeDb();
    expect(
      (await domainError(() => updateEnvelope({ db: badColour.db }, USER, { id: ENVELOPE, color_slot: "cyan" as never })))
        .code,
    ).toBe("validation_failed");

    const viewer = fakeDb({ role: "viewer" });
    expect(
      (await domainError(() => updateEnvelope({ db: viewer.db }, USER, { id: ENVELOPE, name: "Casa" }))).code,
    ).toBe("forbidden");
    const missing = fakeDb({ envelope: null });
    expect(
      (await domainError(() => updateEnvelope({ db: missing.db }, USER, { id: ENVELOPE, name: "Casa" }))).code,
    ).toBe("not_found");
    const archivedEnvelope = fakeDb({ archivedEnvelope: true });
    expect(
      (
        await domainError(() =>
          updateEnvelope({ db: archivedEnvelope.db }, USER, { id: ENVELOPE, name: "Casa" }),
        )
      ).code,
    ).toBe("not_found");
    const archived = fakeDb({ archived: true });
    const archivedError = await domainError(() =>
      updateEnvelope({ db: archived.db }, USER, { id: ENVELOPE, name: "Casa" }),
    );
    expect(archivedError.code).toBe("conflict");
    expect(archivedError.details).toMatchObject({ reason: "account_archived" });
    const duplicate = fakeDb({ duplicate: true });
    const duplicateError = await domainError(() =>
      updateEnvelope({ db: duplicate.db }, USER, { id: ENVELOPE, name: "Casa" }),
    );
    expect(duplicateError.code).toBe("conflict");
    expect(duplicateError.details).toMatchObject({ reason: "duplicate_envelope" });
  });

  it("exposes the eight colour tokens accepted by the envelopes table", () => {
    expect(ENVELOPE_COLOR_SLOTS).toEqual([
      "teal",
      "indigo",
      "violet",
      "amber",
      "rose",
      "emerald",
      "sky",
      "slate",
    ]);
  });
});
