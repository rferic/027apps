import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  BUDGET_GROUP_KEYS,
  budgetAlertsForImport,
  budgetPercent,
  budgetStatus,
  currentMonthInTimeZone,
  deleteBudget,
  listBudgets,
  parseMonth,
  upsertBudget,
} from "./budgets";

const USER = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER_ACCOUNT = "11111111-1111-4111-8111-222222222222";

interface BudgetRow {
  id: string;
  account_id: string;
  group_key: string;
  amount_minor: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

interface MovementRow {
  account_id: string;
  bank_account_id?: string;
  occurred_on: string;
  amount_minor: number;
  nature: string;
  category_key: string;
}

interface State {
  budgets: BudgetRow[];
  movements: MovementRow[];
}

function movement(overrides: Partial<MovementRow> = {}): MovementRow {
  return {
    account_id: ACCOUNT,
    occurred_on: "2026-12-05",
    amount_minor: -10000,
    nature: "one_off",
    category_key: "food.groceries",
    ...overrides,
  };
}

function seed(): State {
  return {
    budgets: [
      {
        id: "b1",
        account_id: ACCOUNT,
        group_key: "food",
        amount_minor: 100000,
        created_by: USER,
        updated_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "b2",
        account_id: ACCOUNT,
        group_key: "leisure",
        amount_minor: 20000,
        created_by: USER,
        updated_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
      },
    ],
    movements: [
      movement({ amount_minor: -85000, category_key: "food.groceries" }),
      movement({ amount_minor: -5000, category_key: "food.cafes" }),
      movement({
        occurred_on: "2026-12-06",
        amount_minor: 5000,
        nature: "refund",
        category_key: "food.groceries",
      }),
      movement({ amount_minor: -10000, category_key: "leisure.subscriptions" }),
      // Positive non-refund on a personal category is ignored, as in the report.
      movement({ occurred_on: "2026-12-07", amount_minor: 9999, nature: "one_off", category_key: "food.groceries" }),
      // Non-personal blocks never count towards a budget.
      movement({ amount_minor: -50000, category_key: "trabajo.travel" }),
      movement({ amount_minor: -50000, category_key: "banca.savings" }),
      movement({ amount_minor: 200000, category_key: "income.salary" }),
      movement({ amount_minor: -50000, category_key: "internal.transfer" }),
      // A different account is never included.
      movement({ account_id: OTHER_ACCOUNT, amount_minor: -99999 }),
      // A different month is never included.
      movement({ occurred_on: "2026-11-30", amount_minor: -99999 }),
    ],
  };
}

function fakeDb(
  state: State,
  options: {
    role?: string | null;
    archived?: boolean;
    currency?: string;
    banks?: { id: string; account_id: string }[];
  } = {},
) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const client: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("from module_finances.bank_accounts")) {
        const id = String(params[0]);
        return { rows: (options.banks ?? []).filter((bank) => bank.id === id) };
      }
      if (sql.includes("from module_finances.accounts a")) {
        const role = options.role === undefined ? "member" : options.role;
        return {
          rows: role
            ? [
                {
                  id: ACCOUNT,
                  base_currency: options.currency ?? "eur",
                  archived_at: options.archived ? "2026-12-10T10:00:00.000Z" : null,
                  role,
                },
              ]
            : [],
        };
      }
      if (sql.startsWith("select") && sql.includes("from module_finances.category_budgets")) {
        const accountId = String(params[0]);
        return {
          rows: state.budgets.filter(
            (budget) => budget.account_id === accountId,
          ) as unknown as Record<string, unknown>[],
        };
      }
      if (sql.includes("from module_finances.movements mv")) {
        const accountId = String(params[0]);
        const from = String(params[1]);
        const to = String(params[2]);
        const bankAccountId = params[3] ? String(params[3]) : null;
        return {
          rows: state.movements.filter(
            (row) =>
              row.account_id === accountId &&
              row.occurred_on >= from &&
              row.occurred_on <= to &&
              (bankAccountId === null || row.bank_account_id === bankAccountId),
          ) as unknown as Record<string, unknown>[],
        };
      }
      if (sql.includes("insert into module_finances.category_budgets")) {
        const [accountId, groupKey, amountMinor, actorId, now] = params as [
          string,
          string,
          number,
          string,
          string,
        ];
        const existing = state.budgets.find(
          (budget) => budget.account_id === accountId && budget.group_key === groupKey,
        );
        if (existing) {
          existing.amount_minor = amountMinor;
          existing.updated_by = actorId;
          existing.updated_at = now;
          return { rows: [{ ...existing }] };
        }
        const created: BudgetRow = {
          id: `b${state.budgets.length + 1}`,
          account_id: accountId,
          group_key: groupKey,
          amount_minor: amountMinor,
          created_by: actorId,
          updated_by: actorId,
          created_at: now,
          updated_at: now,
        };
        state.budgets.push(created);
        return { rows: [{ ...created }] };
      }
      if (sql.includes("delete from module_finances.category_budgets")) {
        const [accountId, groupKey] = params as [string, string];
        state.budgets = state.budgets.filter(
          (budget) => !(budget.account_id === accountId && budget.group_key === groupKey),
        );
        return { rows: [] };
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

describe("budget catalogue groups", () => {
  it("allows only personal-spending groups and excludes banca, internal, income and trabajo", () => {
    expect(BUDGET_GROUP_KEYS).toEqual([
      "home",
      "utilities",
      "food",
      "vehicle",
      "health",
      "family",
      "leisure",
      "shopping",
      "finance",
      "otros",
    ]);
    for (const excluded of ["banca", "internal", "income", "trabajo"]) {
      expect(BUDGET_GROUP_KEYS).not.toContain(excluded);
    }
  });
});

describe("budget thresholds and month helpers", () => {
  it("flags warning at exactly 80 % and exceeded at exactly 100 %", () => {
    expect(budgetStatus(1000, 799)).toBe("ok");
    expect(budgetStatus(1000, 800)).toBe("warning");
    expect(budgetStatus(1000, 999)).toBe("warning");
    expect(budgetStatus(1000, 1000)).toBe("exceeded");
    expect(budgetStatus(1000, 1200)).toBe("exceeded");
    expect(budgetStatus(300, 240)).toBe("warning");
    expect(budgetStatus(300, 239)).toBe("ok");
    expect(budgetStatus(300, 300)).toBe("exceeded");
    expect(budgetStatus(0, 100)).toBe("ok");
    expect(budgetPercent(1000, 850)).toBe(85);
    expect(budgetPercent(1000, 1044)).toBe(104);
    expect(budgetPercent(1000, 0)).toBe(0);
  });

  it("parses a calendar month into its full date bounds and rejects malformed values", () => {
    expect(parseMonth("2026-12")).toEqual({
      month: "2026-12",
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(parseMonth("2024-02")).toEqual({
      month: "2024-02",
      from: "2024-02-01",
      to: "2024-02-29",
    });
    expect(parseMonth("2026-02").to).toBe("2026-02-28");
    for (const bad of ["", "2026-13", "2026-00", "2026-1", "1999-12", "2101-01", "not-a-month"]) {
      expect(() => parseMonth(bad)).toThrow(DomainError);
    }
  });

  it("resolves the current month in the instance time zone with a UTC fallback", () => {
    const instant = new Date("2026-12-31T23:30:00.000Z");
    expect(currentMonthInTimeZone("UTC", instant)).toBe("2026-12");
    expect(currentMonthInTimeZone("Europe/Madrid", instant)).toBe("2027-01");
    expect(currentMonthInTimeZone("America/New_York", instant)).toBe("2026-12");
    expect(currentMonthInTimeZone("Mars/Base", instant)).toBe("2026-12");
    expect(currentMonthInTimeZone(null, instant)).toBe("2026-12");
  });
});

describe("listBudgets", () => {
  it("returns each configured budget with spending that matches the report netting", async () => {
    const state = seed();
    const { client, statements } = fakeDb(state, { role: "viewer", currency: "eur" });
    const result = await listBudgets(
      { db: client, now: () => new Date("2026-12-15T10:00:00.000Z") },
      USER,
      { accountId: ACCOUNT, month: "2026-12" },
    );
    expect(result).toEqual({
      account_id: ACCOUNT,
      currency: "EUR",
      month: "2026-12",
      budgets: [
        {
          group_key: "food",
          month: "2026-12",
          amount_minor: 100000,
          spent_minor: 85000, // 85000 + 5000 groceries/cafes, refund -5000, non-refund income ignored
          remaining_minor: 15000,
          percent: 85,
          status: "warning",
        },
        {
          group_key: "leisure",
          month: "2026-12",
          amount_minor: 20000,
          spent_minor: 10000,
          remaining_minor: 10000,
          percent: 50,
          status: "ok",
        },
      ],
    });
    const movementQuery = statements.find((entry) => entry.sql.includes("from module_finances.movements mv"));
    expect(movementQuery?.params).toEqual([ACCOUNT, "2026-12-01", "2026-12-31", null]);
  });

  it("returns an empty list when the account has no budgets and defaults the month in its time zone", async () => {
    const state = seed();
    state.budgets = [];
    const { client } = fakeDb(state);
    const result = await listBudgets(
      { db: client, now: () => new Date("2026-12-31T23:30:00.000Z") },
      USER,
      { accountId: ACCOUNT, timeZone: "Europe/Madrid" },
    );
    expect(result.month).toBe("2027-01");
    expect(result.budgets).toEqual([]);
  });

  it("lets a viewer read, rejects non-members with not_found and validates month and ids", async () => {
    const state = seed();
    const { client } = fakeDb(state, { role: "viewer" });
    await expect(listBudgets({ db: client }, USER, { accountId: ACCOUNT, month: "2026-12" })).resolves.toMatchObject({
      budgets: expect.any(Array),
    });

    const outsider = fakeDb(seed(), { role: null });
    const missing = await domainError(() =>
      listBudgets({ db: outsider.client }, USER, { accountId: ACCOUNT, month: "2026-12" }),
    );
    expect(missing.code).toBe("not_found");

    const invalidMonth = await domainError(() =>
      listBudgets({ db: client }, USER, { accountId: ACCOUNT, month: "2026-13" }),
    );
    expect(invalidMonth.code).toBe("validation_failed");
    expect(invalidMonth.details).toMatchObject({ reason: "invalid_month" });

    const invalidAccount = await domainError(() =>
      listBudgets({ db: client }, USER, { accountId: "not-a-uuid" }),
    );
    expect(invalidAccount.code).toBe("validation_failed");
  });

  it("marks spent over the amount as exceeded with a negative remainder", async () => {
    const state = seed();
    state.budgets = [state.budgets[1]!]; // leisure budget 20000
    state.movements = [movement({ amount_minor: -25000, category_key: "leisure.travel" })];
    const { client } = fakeDb(state);
    const result = await listBudgets({ db: client }, USER, { accountId: ACCOUNT, month: "2026-12" });
    expect(result.budgets[0]).toMatchObject({
      group_key: "leisure",
      spent_minor: 25000,
      remaining_minor: -5000,
      percent: 125,
      status: "exceeded",
    });
  });

  it("recomputes budget progress for one bank account and rejects foreign or malformed banks", async () => {
    const BANK_A = "22222222-2222-4222-8222-222222222222";
    const BANK_B = "22222222-2222-4222-8222-333333333333";
    const state = seed();
    state.movements = [
      movement({ amount_minor: -30000, bank_account_id: BANK_A }),
      movement({ amount_minor: -55000, bank_account_id: BANK_B }),
    ];
    const { client, statements } = fakeDb(state, {
      banks: [
        { id: BANK_A, account_id: ACCOUNT },
        { id: BANK_B, account_id: ACCOUNT },
      ],
    });
    const scoped = await listBudgets({ db: client }, USER, {
      accountId: ACCOUNT,
      month: "2026-12",
      bankAccountId: BANK_A,
    });
    expect(scoped.budgets.find((budget) => budget.group_key === "food")).toMatchObject({
      spent_minor: 30000,
      percent: 30,
      status: "ok",
    });
    const movementQuery = statements.find((entry) =>
      entry.sql.includes("from module_finances.movements mv"),
    );
    expect(movementQuery?.sql).toContain("mv.bank_account_id = $4::uuid");
    expect(movementQuery?.params).toEqual([ACCOUNT, "2026-12-01", "2026-12-31", BANK_A]);

    const foreign = await domainError(() =>
      listBudgets({ db: client }, USER, {
        accountId: ACCOUNT,
        month: "2026-12",
        bankAccountId: "22222222-2222-4222-8222-444444444444",
      }),
    );
    expect(foreign.code).toBe("not_found");
    const malformed = await domainError(() =>
      listBudgets({ db: client }, USER, {
        accountId: ACCOUNT,
        month: "2026-12",
        bankAccountId: "nope",
      }),
    );
    expect(malformed.code).toBe("validation_failed");
  });
});

describe("upsertBudget and deleteBudget", () => {
  it("creates and updates a budget inside one transaction, storing who and when", async () => {
    const state = seed();
    state.budgets = [];
    const { client, statements } = fakeDb(state, { role: "member" });
    let transactions = 0;
    const deps = {
      db: { query: async () => { throw new Error("unexpected direct query outside transaction"); } },
      now: () => new Date("2026-12-15T10:00:00.000Z"),
      withTransaction: async <T,>(work: (db: QueryClient) => Promise<T>) => {
        transactions += 1;
        return work(client);
      },
    };
    const created = await upsertBudget(deps, USER, ACCOUNT, "food", { amount_minor: 45000 });
    expect(transactions).toBe(1);
    expect(created).toMatchObject({
      account_id: ACCOUNT,
      group_key: "food",
      amount_minor: 45000,
      created_by: USER,
      updated_by: USER,
      created_at: "2026-12-15T10:00:00.000Z",
      updated_at: "2026-12-15T10:00:00.000Z",
    });
    expect(state.budgets).toHaveLength(1);

    const updated = await upsertBudget(deps, USER, ACCOUNT, "food", { amount_minor: 60000 });
    expect(updated.amount_minor).toBe(60000);
    expect(state.budgets).toHaveLength(1);
    expect(statements.filter((entry) => entry.sql.includes("insert into module_finances.category_budgets"))).toHaveLength(2);
    expect(statements.find((entry) => entry.sql.includes("insert into"))?.sql).toContain(
      "on conflict (account_id, group_key) do update",
    );
  });

  it("rejects a viewer, a non-member, an archived group and non-personal or unknown groups", async () => {
    for (const groupKey of ["banca", "internal", "income", "trabajo", "unknown", "Food", ""]) {
      const state = seed();
      const { client, statements } = fakeDb(state);
      const error = await domainError(() =>
        upsertBudget({ db: client }, USER, ACCOUNT, groupKey, { amount_minor: 1000 }),
      );
      expect(error.code).toBe("validation_failed");
      expect(error.details).toMatchObject({ reason: "invalid_group" });
      expect(statements.some((entry) => entry.sql.includes("insert into"))).toBe(false);
    }
    for (const role of ["viewer", null]) {
      const state = seed();
      const { client, statements } = fakeDb(state, { role });
      const error = await domainError(() =>
        upsertBudget({ db: client }, USER, ACCOUNT, "food", { amount_minor: 1000 }),
      );
      expect(error.code).toBe(role === "viewer" ? "forbidden" : "not_found");
      expect(statements.some((entry) => entry.sql.includes("insert into"))).toBe(false);
    }
    const archived = fakeDb(seed(), { archived: true });
    const error = await domainError(() =>
      upsertBudget({ db: archived.client }, USER, ACCOUNT, "food", { amount_minor: 1000 }),
    );
    expect(error.code).toBe("conflict");
    expect(error.details).toMatchObject({ reason: "account_archived" });
  });

  it("rejects zero, negative, decimal, string, missing and unsafe amounts", async () => {
    for (const input of [
      { amount_minor: 0 },
      { amount_minor: -100 },
      { amount_minor: 12.5 },
      { amount_minor: "100" },
      {},
      { amount_minor: Number.MAX_SAFE_INTEGER + 1 },
      { amount_minor: 100, extra: true },
    ]) {
      const state = seed();
      const { client, statements } = fakeDb(state);
      const error = await domainError(() =>
        upsertBudget({ db: client }, USER, ACCOUNT, "food", input as unknown as { amount_minor: number }),
      );
      expect(error.code).toBe("validation_failed");
      expect(error.details).toMatchObject({ reason: "invalid_amount" });
      expect(statements.some((entry) => entry.sql.includes("insert into"))).toBe(false);
    }
  });

  it("deletes a budget and is idempotent, forbidden for a viewer and rejects non-personal groups", async () => {
    const state = seed();
    const owner = fakeDb(state, { role: "owner" });
    await deleteBudget({ db: owner.client }, USER, ACCOUNT, "food");
    expect(state.budgets.map((budget) => budget.group_key)).toEqual(["leisure"]);
    await expect(
      deleteBudget({ db: owner.client }, USER, ACCOUNT, "food"),
    ).resolves.toBeUndefined();
    expect(state.budgets.map((budget) => budget.group_key)).toEqual(["leisure"]);

    const viewer = fakeDb(seed(), { role: "viewer" });
    const forbidden = await domainError(() =>
      deleteBudget({ db: viewer.client }, USER, ACCOUNT, "food"),
    );
    expect(forbidden.code).toBe("forbidden");

    const invalid = await domainError(() =>
      deleteBudget({ db: owner.client }, USER, ACCOUNT, "banca"),
    );
    expect(invalid.code).toBe("validation_failed");
    expect(invalid.details).toMatchObject({ reason: "invalid_group" });
  });
});

describe("budgetAlertsForImport", () => {
  it("returns no alert when the account has no budgets or the import adds nothing", async () => {
    const state = seed();
    state.budgets = [];
    const { client, statements } = fakeDb(state);
    await expect(
      budgetAlertsForImport(client, ACCOUNT, [
        { occurred_on: "2026-12-05", amount_minor: -100000, nature: "one_off", category_key: "food.groceries" },
      ]),
    ).resolves.toEqual([]);
    // Only the budgets lookup ran; no movement aggregate needed.
    expect(statements.some((entry) => entry.sql.includes("from module_finances.movements mv"))).toBe(false);

    const withBudget = fakeDb(seed());
    await expect(budgetAlertsForImport(withBudget.client, ACCOUNT, [])).resolves.toEqual([]);
    expect(withBudget.statements).toHaveLength(0);
  });

  it("warns when an import crosses 80 % and flags exceeded when it crosses 100 %", async () => {
    const state = seed();
    state.budgets = [
      {
        id: "b1",
        account_id: ACCOUNT,
        group_key: "food",
        amount_minor: 100000,
        created_by: USER,
        updated_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "b2",
        account_id: ACCOUNT,
        group_key: "leisure",
        amount_minor: 20000,
        created_by: USER,
        updated_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
      },
    ];
    // After the import (the transaction already inserted the rows): food 85000
    // (85 %, warning), leisure 22000 (110 %, exceeded).
    state.movements = [
      movement({ amount_minor: -85000, category_key: "food.groceries" }),
      movement({ amount_minor: -22000, category_key: "leisure.subscriptions" }),
    ];
    const { client } = fakeDb(state);
    const alerts = await budgetAlertsForImport(client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: -15000, nature: "one_off", category_key: "food.groceries" },
      { occurred_on: "2026-12-21", amount_minor: -20000, nature: "one_off", category_key: "leisure.travel" },
    ]);
    expect(alerts).toEqual([
      {
        group_key: "food",
        month: "2026-12",
        amount_minor: 100000,
        spent_minor: 85000,
        percent: 85,
        status: "warning",
      },
      {
        group_key: "leisure",
        month: "2026-12",
        amount_minor: 20000,
        spent_minor: 22000,
        percent: 110,
        status: "exceeded",
      },
    ]);
  });

  it("does not alert when the group was already over before the import or when a refund lowers it", async () => {
    const state = seed();
    state.budgets = [
      {
        id: "b1",
        account_id: ACCOUNT,
        group_key: "food",
        amount_minor: 20000,
        created_by: USER,
        updated_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
      },
    ];
    // Before 25000 (already exceeded); after 30000 (still exceeded): no alert.
    state.movements = [
      movement({ amount_minor: -30000, category_key: "food.groceries" }),
    ];
    const alreadyOver = await budgetAlertsForImport(fakeDb(state).client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: -5000, nature: "one_off", category_key: "food.groceries" },
    ]);
    expect(alreadyOver).toEqual([]);

    // Before 25000 exceeded; after 15000 ok because of a 10000 refund: no alert.
    state.movements = [
      movement({ amount_minor: -15000, category_key: "food.groceries" }),
    ];
    const refund = await budgetAlertsForImport(fakeDb(state).client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: 10000, nature: "refund", category_key: "food.groceries" },
    ]);
    expect(refund).toEqual([]);

    // Before 15000 (75 %) → after 16000 (80 %) is the exact warning boundary.
    state.movements = [
      movement({ amount_minor: -16000, category_key: "food.groceries" }),
    ];
    const boundary = await budgetAlertsForImport(fakeDb(state).client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: -1000, nature: "one_off", category_key: "food.groceries" },
    ]);
    expect(boundary).toEqual([
      {
        group_key: "food",
        month: "2026-12",
        amount_minor: 20000,
        spent_minor: 16000,
        percent: 80,
        status: "warning",
      },
    ]);

    // 85 % → 90 % stays warning: no alert.
    state.movements = [
      movement({ amount_minor: -18000, category_key: "food.groceries" }),
    ];
    const sameBand = await budgetAlertsForImport(fakeDb(state).client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: -1000, nature: "one_off", category_key: "food.groceries" },
    ]);
    expect(sameBand).toEqual([]);

    // 90 % warning → 105 % exceeded: alert exceeded.
    state.movements = [
      movement({ amount_minor: -21000, category_key: "food.groceries" }),
    ];
    const jump = await budgetAlertsForImport(fakeDb(state).client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: -3000, nature: "one_off", category_key: "food.groceries" },
    ]);
    expect(jump).toEqual([
      {
        group_key: "food",
        month: "2026-12",
        amount_minor: 20000,
        spent_minor: 21000,
        percent: 105,
        status: "exceeded",
      },
    ]);
  });

  it("evaluates every touched calendar month and ignores non-personal or unbudgeted groups", async () => {
    const state = seed();
    state.budgets = [
      {
        id: "b1",
        account_id: ACCOUNT,
        group_key: "vehicle",
        amount_minor: 10000,
        created_by: USER,
        updated_by: USER,
        created_at: "2026-12-01T10:00:00.000Z",
        updated_at: "2026-12-01T10:00:00.000Z",
      },
    ];
    state.movements = [
      movement({ occurred_on: "2026-11-20", amount_minor: -9000, category_key: "vehicle.fuel" }),
      movement({ occurred_on: "2026-12-20", amount_minor: -11000, category_key: "vehicle.fuel" }),
    ];
    const alerts = await budgetAlertsForImport(fakeDb(state).client, ACCOUNT, [
      { occurred_on: "2026-12-20", amount_minor: -2000, nature: "one_off", category_key: "vehicle.fuel" },
      { occurred_on: "2026-12-20", amount_minor: -5000, nature: "one_off", category_key: "trabajo.travel" },
      { occurred_on: "2026-12-20", amount_minor: -5000, nature: "one_off", category_key: "food.groceries" },
      { occurred_on: "2026-12-20", amount_minor: 200000, nature: "one_off", category_key: "income.salary" },
    ]);
    expect(alerts).toEqual([
      {
        group_key: "vehicle",
        month: "2026-12",
        amount_minor: 10000,
        spent_minor: 11000,
        percent: 110,
        status: "exceeded",
      },
    ]);
  });
});
