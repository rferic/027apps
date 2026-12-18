import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const MOVEMENT = "44444444-4444-4444-8444-444444444444";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const movements = vi.hoisted(() => ({ bulkUpdateMovements: vi.fn() }));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/finances/movements.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/finances/movements.js")>();
  return { ...actual, bulkUpdateMovements: movements.bulkUpdateMovements };
});

import { POST as bulkRoute } from "./route";

const dryRunResult = {
  dry_run: true,
  matched_count: 2,
  updated_count: 0,
  rule_updated: false,
  distinct_concepts: 1,
  learn_rule_possible: true,
  truncated: false,
  sample: [
    {
      id: MOVEMENT,
      occurred_on: "2026-11-03",
      concept: "COMPRA MERCADONA",
      amount_minor: -4250,
      currency: "EUR",
      category_key: "food.groceries",
      normalized_concept: "mercadona",
    },
  ],
};

function request(body: unknown, method = "POST"): Request {
  return new Request("http://localhost/api/v1/finances/movements/bulk", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const body = {
  account_id: ACCOUNT,
  filters: { categories: ["food.groceries"], from: "2026-11-01" },
  changes: { category_key: "home.goods", beneficiary: "household" },
  dry_run: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  movements.bulkUpdateMovements.mockResolvedValue(dryRunResult);
});

describe("POST /finances/movements/bulk", () => {
  it("requires finances:read_write and rejects anonymous callers", async () => {
    infra.caller = { kind: "anon" };
    const anonymous = await bulkRoute(request(body));
    expect(anonymous.status).toBe(401);
    expect(movements.bulkUpdateMovements).not.toHaveBeenCalled();

    infra.caller = session;
    infra.scopes = ["finances:read"];
    const readOnly = await bulkRoute(request(body));
    expect(readOnly.status).toBe(403);
    await expect(readOnly.json()).resolves.toMatchObject({
      error: { code: "insufficient_scope" },
    });
    expect(movements.bulkUpdateMovements).not.toHaveBeenCalled();
  });

  it("delegates a valid dry-run payload and returns the result without caching", async () => {
    const response = await bulkRoute(request(body));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    await expect(response.json()).resolves.toEqual(dryRunResult);
    expect(movements.bulkUpdateMovements).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      body,
    );
  });

  it("rejects malformed bodies before the use case runs", async () => {
    for (const invalid of [
      { ...body, account_id: "not-a-uuid" },
      { ...body, changes: {} },
      { ...body, filters: { account_id: ACCOUNT } },
      { ...body, filters: { ...body.filters, from: "2026-13-01" } },
      { ...body, changes: { category_key: "home.goods", amount_minor: 100 } },
      { ...body, extra: true },
    ]) {
      const response = await bulkRoute(request(invalid));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "validation_failed" },
      });
    }
    expect(movements.bulkUpdateMovements).not.toHaveBeenCalled();
  });
});
