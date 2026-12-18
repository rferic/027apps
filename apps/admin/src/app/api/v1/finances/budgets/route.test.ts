import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * Monthly budget routes at the door: reads need `finances:read`, writes need
 * `finances:read_write`, the group key comes from the path and the account
 * from the query string, and the instance time zone feeds the default month.
 */
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  timeZone: "Europe/Madrid" as string | null,
}));

const budgets = vi.hoisted(() => ({
  listBudgets: vi.fn(),
  upsertBudget: vi.fn(),
  deleteBudget: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: {
      db: {
        query: async (sql: string) => {
          if (sql.includes("from public.settings")) {
            return { rows: infra.timeZone ? [{ value: infra.timeZone }] : [] };
          }
          return { rows: [] };
        },
      },
    },
  }),
  runInTransaction: vi.fn(),
}));
vi.mock("@027apps/finances/budgets.js", () => budgets);

import { GET as listBudgetsRoute } from "./route";
import { DELETE as deleteBudgetRoute, PUT as upsertBudgetRoute } from "./[groupKey]/route";

function request(path: string, method = "GET", body?: unknown): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

const budgetsView = {
  account_id: ACCOUNT,
  currency: "EUR",
  month: "2026-12",
  budgets: [
    {
      group_key: "food",
      month: "2026-12",
      amount_minor: 50000,
      spent_minor: 42500,
      remaining_minor: 7500,
      percent: 85,
      status: "warning",
    },
  ],
};
const budgetView = {
  account_id: ACCOUNT,
  group_key: "food",
  amount_minor: 50000,
  created_by: USER,
  updated_by: USER,
  created_at: "2026-12-15T10:00:00.000Z",
  updated_at: "2026-12-15T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  infra.timeZone = "Europe/Madrid";
  budgets.listBudgets.mockResolvedValue(budgetsView);
  budgets.upsertBudget.mockResolvedValue(budgetView);
  budgets.deleteBudget.mockResolvedValue(undefined);
});

describe("Finances budget routes", () => {
  it("requires authentication and scopes", async () => {
    infra.caller = { kind: "anon" };
    expect((await listBudgetsRoute(request(`/budgets?account_id=${ACCOUNT}`))).status).toBe(401);
    infra.caller = session;
    infra.scopes = null;
    expect((await listBudgetsRoute(request(`/budgets?account_id=${ACCOUNT}`))).status).toBe(403);
    infra.scopes = ["finances:read"];
    expect(
      (await upsertBudgetRoute(
        request(`/budgets/food?account_id=${ACCOUNT}`, "PUT", { amount_minor: 50000 }),
        params({ groupKey: "food" }),
      )).status,
    ).toBe(403);
    expect(
      (await deleteBudgetRoute(
        request(`/budgets/food?account_id=${ACCOUNT}`, "DELETE"),
        params({ groupKey: "food" }),
      )).status,
    ).toBe(403);
    expect(budgets.upsertBudget).not.toHaveBeenCalled();
    expect(budgets.deleteBudget).not.toHaveBeenCalled();
  });

  it("lists budgets with finances:read and passes the month and instance time zone", async () => {
    const response = await listBudgetsRoute(request(`/budgets?account_id=${ACCOUNT}&month=2026-12`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual(budgetsView);
    expect(budgets.listBudgets).toHaveBeenCalledWith(expect.anything(), USER, {
      accountId: ACCOUNT,
      month: "2026-12",
      timeZone: "Europe/Madrid",
    });

    const defaulted = await listBudgetsRoute(request(`/budgets?account_id=${ACCOUNT}`));
    expect(defaulted.status).toBe(200);
    expect(budgets.listBudgets).toHaveBeenLastCalledWith(expect.anything(), USER, {
      accountId: ACCOUNT,
      timeZone: "Europe/Madrid",
    });
  });

  it("forwards bank_account_id and rejects a malformed bank id", async () => {
    const BANK = "22222222-2222-4222-8222-222222222222";
    const response = await listBudgetsRoute(
      request(`/budgets?account_id=${ACCOUNT}&month=2026-12&bank_account_id=${BANK}`),
    );
    expect(response.status).toBe(200);
    expect(budgets.listBudgets).toHaveBeenLastCalledWith(
      expect.anything(),
      USER,
      expect.objectContaining({ accountId: ACCOUNT, bankAccountId: BANK }),
    );
    budgets.listBudgets.mockClear();
    const bad = await listBudgetsRoute(
      request(`/budgets?account_id=${ACCOUNT}&bank_account_id=not-a-uuid`),
    );
    expect(bad.status).toBe(400);
    expect(budgets.listBudgets).not.toHaveBeenCalled();
  });

  it("validates the account_id query and leaves month bounds to the use case", async () => {
    const missing = await listBudgetsRoute(request("/budgets"));
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      error: { code: "validation_failed" },
    });
    const malformed = await listBudgetsRoute(request("/budgets?account_id=not-a-uuid"));
    expect(malformed.status).toBe(400);
    expect(budgets.listBudgets).not.toHaveBeenCalled();

    budgets.listBudgets.mockRejectedValueOnce(
      new (await import("@027apps/core/errors.js")).DomainError(
        "validation_failed",
        "Invalid month",
        { reason: "invalid_month" },
      ),
    );
    const badMonth = await listBudgetsRoute(request(`/budgets?account_id=${ACCOUNT}&month=2026-13`));
    expect(badMonth.status).toBe(400);
    await expect(badMonth.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { reason: "invalid_month" } },
    });
  });

  it("upserts a budget with read_write and returns the stored entry", async () => {
    const response = await upsertBudgetRoute(
      request(`/budgets/food?account_id=${ACCOUNT}`, "PUT", { amount_minor: 50000 }),
      params({ groupKey: "food" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ budget: budgetView });
    expect(budgets.upsertBudget).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      "food",
      { amount_minor: 50000 },
    );
  });

  it("rejects a malformed body or missing account before calling the use case", async () => {
    const badBody = await upsertBudgetRoute(
      request(`/budgets/food?account_id=${ACCOUNT}`, "PUT", { amount_minor: "50000" }),
      params({ groupKey: "food" }),
    );
    expect(badBody.status).toBe(400);
    const badQuery = await upsertBudgetRoute(
      request("/budgets/food", "PUT", { amount_minor: 50000 }),
      params({ groupKey: "food" }),
    );
    expect(badQuery.status).toBe(400);
    expect(budgets.upsertBudget).not.toHaveBeenCalled();
  });

  it("deletes a budget with read_write and answers 204", async () => {
    const response = await deleteBudgetRoute(
      request(`/budgets/food?account_id=${ACCOUNT}`, "DELETE"),
      params({ groupKey: "food" }),
    );
    expect(response.status).toBe(204);
    expect(budgets.deleteBudget).toHaveBeenCalledWith(expect.anything(), USER, ACCOUNT, "food");
  });
});
