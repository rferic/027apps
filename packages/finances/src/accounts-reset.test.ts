import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { resetAccountData } from "./accounts";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";

interface State {
  movements: Array<{ id: string; account_id: string; import_id: string | null }>;
  imports: Array<{ id: string; account_id: string }>;
  decisions: Array<{ id: string; account_id: string; movement_id: string }>;
  rules: Array<{ id: string; account_id: string; learned_from: unknown }>;
  envelopes: Array<{ id: string; account_id: string }>;
  banks: Array<{ id: string; account_id: string; import_profile: unknown }>;
  members: Array<{ id: string; account_id: string; role: string }>;
  coreAiUsage: Array<{ id: string }>;
  budgets: Array<{ id: string; account_id: string; group_key: string; amount_minor: number }>;
  recurringOverrides: Array<{ account_id: string; series_key: string; status: string }>;
}

function seed(): State {
  return {
    movements: [
      { id: "m1", account_id: ACCOUNT, import_id: "i1" },
      { id: "m2", account_id: ACCOUNT, import_id: "i1" },
      { id: "m3", account_id: OTHER_ACCOUNT, import_id: "i2" },
    ],
    imports: [
      { id: "i1", account_id: ACCOUNT },
      { id: "i2", account_id: OTHER_ACCOUNT },
    ],
    decisions: [
      { id: "d1", account_id: ACCOUNT, movement_id: "m1" },
      { id: "d2", account_id: ACCOUNT, movement_id: "m2" },
      { id: "d3", account_id: OTHER_ACCOUNT, movement_id: "m3" },
    ],
    rules: [
      { id: "r1", account_id: ACCOUNT, learned_from: { movement_id: "m1" } },
      { id: "r2", account_id: OTHER_ACCOUNT, learned_from: null },
    ],
    envelopes: [{ id: "e1", account_id: ACCOUNT }],
    banks: [{ id: "b1", account_id: ACCOUNT, import_profile: { date_column: "Fecha" } }],
    members: [
      { id: "mb1", account_id: ACCOUNT, role: "owner" },
      { id: "mb2", account_id: OTHER_ACCOUNT, role: "owner" },
    ],
    coreAiUsage: [{ id: "ai1" }],
    budgets: [{ id: "b1", account_id: ACCOUNT, group_key: "food", amount_minor: 50000 }],
    recurringOverrides: [
      { account_id: ACCOUNT, series_key: "netflix", status: "confirmed" },
      { account_id: OTHER_ACCOUNT, series_key: "agua", status: "muted" },
    ],
  };
}

function fakeDb(state: State, options: { role?: string | null; name?: string; archived?: boolean } = {}) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const client: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finances.accounts a")) {
        const role = options.role === undefined ? "owner" : options.role;
        return {
          rows: role
            ? [
                {
                  id: ACCOUNT,
                  name: options.name ?? "Familia",
                  archived_at: options.archived ? "2026-12-10T10:00:00.000Z" : null,
                  role,
                },
              ]
            : [],
        };
      }
      if (sql.includes("delete from module_finances.movement_decisions")) {
        const accountId = String(params[0]);
        const movementIds = new Set(
          state.movements.filter((m) => m.account_id === accountId).map((m) => m.id),
        );
        const removed = state.decisions.filter(
          (d) => d.account_id === accountId || movementIds.has(d.movement_id),
        );
        state.decisions = state.decisions.filter((d) => !removed.includes(d));
        return { rows: removed.map((d) => ({ id: d.id })) };
      }
      if (sql.includes("delete from module_finances.movements where account_id = $1")) {
        const accountId = String(params[0]);
        const removed = state.movements.filter((m) => m.account_id === accountId);
        state.movements = state.movements.filter((m) => m.account_id !== accountId);
        return { rows: removed.map((m) => ({ id: m.id })) };
      }
      if (sql.includes("delete from module_finances.imports where account_id = $1")) {
        const accountId = String(params[0]);
        const removed = state.imports.filter((i) => i.account_id === accountId);
        state.imports = state.imports.filter((i) => i.account_id !== accountId);
        return { rows: removed.map((i) => ({ id: i.id })) };
      }
      if (sql.includes("delete from module_finances.recurring_series_overrides where account_id = $1")) {
        const accountId = String(params[0]);
        const removed = state.recurringOverrides.filter((o) => o.account_id === accountId);
        state.recurringOverrides = state.recurringOverrides.filter(
          (o) => o.account_id !== accountId,
        );
        return { rows: removed.map((o) => ({ series_key: o.series_key })) };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  return { client, statements };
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

describe("resetAccountData", () => {
  it("rejects a wrong or blank confirmation without deleting anything", async () => {
    for (const confirmName of ["", "   ", "familia", "Familia 2", "Casa"]) {
      const state = seed();
      const { client, statements } = fakeDb(state, { name: "Familia" });
      const error = await domainError(() =>
        resetAccountData({ db: client }, USER, ACCOUNT, { confirmName }),
      );
      expect(error.code).toBe("validation_failed");
      expect(error.details).toMatchObject({ reason: "confirmation_mismatch" });
      expect(state.movements).toHaveLength(3);
      expect(state.imports).toHaveLength(2);
      expect(state.decisions).toHaveLength(3);
      expect(statements.some((entry) => entry.sql.includes("delete from"))).toBe(false);
    }
  });

  it("is forbidden for an editor and a viewer and not_found for a non-member", async () => {
    for (const role of ["member", "viewer"]) {
      const state = seed();
      const { client } = fakeDb(state, { role });
      const error = await domainError(() =>
        resetAccountData({ db: client }, USER, ACCOUNT, { confirmName: "Familia" }),
      );
      expect(error.code).toBe("forbidden");
      expect(state.movements).toHaveLength(3);
    }
    const state = seed();
    const { client, statements } = fakeDb(state, { role: null });
    const error = await domainError(() =>
      resetAccountData({ db: client }, USER, ACCOUNT, { confirmName: "Familia" }),
    );
    expect(error.code).toBe("not_found");
    expect(statements.some((entry) => entry.sql.includes("delete from"))).toBe(false);
  });

  it("rejects an archived group without deleting its data", async () => {
    const state = seed();
    const { client } = fakeDb(state, { archived: true });
    const error = await domainError(() =>
      resetAccountData({ db: client }, USER, ACCOUNT, { confirmName: "Familia" }),
    );
    expect(error.code).toBe("conflict");
    expect(error.details).toMatchObject({ reason: "account_archived" });
    expect(state.movements).toHaveLength(3);
  });

  it("owner clears exactly the group's movements, imports and decisions in one transaction", async () => {
    const state = seed();
    const { client, statements } = fakeDb(state, { name: "Familia" });
    let transactions = 0;
    const result = await resetAccountData(
      {
        db: { query: async () => { throw new Error("unexpected direct query outside transaction"); } },
        withTransaction: async (work) => {
          transactions += 1;
          return work(client);
        },
      },
      USER,
      ACCOUNT,
      { confirmName: "  Familia  " },
    );
    expect(transactions).toBe(1);
    expect(result).toEqual({
      account_id: ACCOUNT,
      deleted: { movements: 2, imports: 1, recurring_overrides: 1 },
    });
    // Only this group's imported data was deleted, in dependency order.
    expect(state.movements.map((row) => row.id)).toEqual(["m3"]);
    expect(state.imports.map((row) => row.id)).toEqual(["i2"]);
    expect(state.decisions.map((row) => row.id)).toEqual(["d3"]);
    expect(state.recurringOverrides.map((row) => row.series_key)).toEqual(["agua"]);
    const deletes = statements.filter((entry) => entry.sql.includes("delete from"));
    expect(deletes.map((entry) => entry.params)).toEqual([
      [ACCOUNT],
      [ACCOUNT],
      [ACCOUNT],
      [ACCOUNT],
    ]);
    expect(deletes[0]!.sql).toContain("movement_decisions");
    expect(deletes[1]!.sql).toContain("module_finances.movements");
    expect(deletes[2]!.sql).toContain("module_finances.imports");
    expect(deletes[3]!.sql).toContain("recurring_series_overrides");
    expect(statements.some((entry) => entry.sql.includes("for update of a"))).toBe(true);
    // Group, members, bank accounts (with import profile), envelopes, rules,
    // concept settings and Core audit rows stay untouched.
    expect(state.rules).toHaveLength(2);
    expect(state.rules[0]!.learned_from).toEqual({ movement_id: "m1" });
    expect(state.envelopes).toEqual([{ id: "e1", account_id: ACCOUNT }]);
    expect(state.banks).toEqual([
      { id: "b1", account_id: ACCOUNT, import_profile: { date_column: "Fecha" } },
    ]);
    expect(state.members).toHaveLength(2);
    expect(state.coreAiUsage).toEqual([{ id: "ai1" }]);
    for (const entry of statements) {
      const sql = entry.sql.toLowerCase();
      if (!sql.includes("delete from")) continue;
      for (const table of [
        "accounts",
        "members",
        "bank_accounts",
        "envelopes",
        "rules",
        "concept_patterns",
        "member_events",
        "statement_reminder_log",
        "ai_usage",
      ]) {
        expect(sql).not.toContain(`delete from module_finances.${table}`);
        expect(sql).not.toContain(`delete from public.${table}`);
      }
    }
  });

  it("is idempotent when the group has no imported data left", async () => {
    const state = seed();
    const { client } = fakeDb(state, { name: "Familia" });
    const deps = { db: client };
    const first = await resetAccountData(deps, USER, ACCOUNT, { confirmName: "Familia" });
    expect(first.deleted).toEqual({ movements: 2, imports: 1, recurring_overrides: 1 });
    const second = await resetAccountData(deps, USER, ACCOUNT, { confirmName: "Familia" });
    expect(second).toEqual({
      account_id: ACCOUNT,
      deleted: { movements: 0, imports: 0, recurring_overrides: 0 },
    });
    expect(state.movements.map((row) => row.id)).toEqual(["m3"]);
  });

  it("keeps the group's monthly budgets when clearing imported data", async () => {
    const state = seed();
    const { client } = fakeDb(state, { name: "Familia" });
    await resetAccountData({ db: client }, USER, ACCOUNT, { confirmName: "Familia" });
    expect(state.movements.filter((m) => m.account_id === ACCOUNT)).toHaveLength(0);
    expect(state.budgets).toEqual([
      { id: "b1", account_id: ACCOUNT, group_key: "food", amount_minor: 50000 },
    ]);
  });
});
