import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * Recurring expenses routes at the door: reads need `finances:read`, writes
 * need `finances:read_write`, the series key comes from the path and the
 * account from the query string; `include_muted` accepts true/1.
 */
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const recurring = vi.hoisted(() => ({
  listRecurring: vi.fn(),
  setRecurringStatus: vi.fn(),
  clearRecurringStatus: vi.fn(),
}));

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
vi.mock("@027apps/finances/recurring.js", () => recurring);

import { GET as listRecurringRoute } from "./route";
import {
  DELETE as clearRecurringRoute,
  PUT as setRecurringRoute,
} from "./[seriesKey]/route";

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

const recurringView = {
  account_id: ACCOUNT,
  currency: "EUR",
  monthly_total_minor: 2299,
  annual_total_minor: 27588,
  series: [
    {
      series_key: "netflix",
      label: "NETFLIX.COM",
      category_key: "leisure.subscriptions",
      group_key: "leisure",
      source: "detected",
      status: "detected",
      confirmed: false,
      muted: false,
      frequency: "monthly",
      typical_interval_days: 30,
      occurrence_count: 3,
      first_seen_on: "2026-09-15",
      last_seen_on: "2026-11-15",
      next_estimated_on: "2026-12-15",
      last_amount_minor: 1299,
      average_amount_minor: 1299,
      monthly_cost_minor: 1299,
      annual_cost_minor: 15588,
      price_changed: false,
      price_trend: "stable",
    },
  ],
};

const overrideView = {
  account_id: ACCOUNT,
  series_key: "netflix",
  status: "confirmed",
  updated_by: USER,
  created_at: "2026-12-17T10:00:00.000Z",
  updated_at: "2026-12-17T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  recurring.listRecurring.mockResolvedValue(recurringView);
  recurring.setRecurringStatus.mockResolvedValue(overrideView);
  recurring.clearRecurringStatus.mockResolvedValue(undefined);
});

describe("Finances recurring routes", () => {
  it("requires authentication and scopes", async () => {
    infra.caller = { kind: "anon" };
    expect((await listRecurringRoute(request(`/recurring?account_id=${ACCOUNT}`))).status).toBe(401);
    infra.caller = session;
    infra.scopes = null;
    expect((await listRecurringRoute(request(`/recurring?account_id=${ACCOUNT}`))).status).toBe(403);
    infra.scopes = ["finances:read"];
    expect(
      (await setRecurringRoute(
        request(`/recurring/netflix?account_id=${ACCOUNT}`, "PUT", { status: "confirmed" }),
        params({ seriesKey: "netflix" }),
      )).status,
    ).toBe(403);
    expect(
      (await clearRecurringRoute(
        request(`/recurring/netflix?account_id=${ACCOUNT}`, "DELETE"),
        params({ seriesKey: "netflix" }),
      )).status,
    ).toBe(403);
    expect(recurring.setRecurringStatus).not.toHaveBeenCalled();
    expect(recurring.clearRecurringStatus).not.toHaveBeenCalled();
  });

  it("lists recurring series with finances:read and parses include_muted", async () => {
    const response = await listRecurringRoute(request(`/recurring?account_id=${ACCOUNT}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual(recurringView);
    expect(recurring.listRecurring).toHaveBeenCalledWith(expect.anything(), USER, {
      accountId: ACCOUNT,
      includeMuted: false,
    });

    await listRecurringRoute(request(`/recurring?account_id=${ACCOUNT}&include_muted=true`));
    expect(recurring.listRecurring).toHaveBeenLastCalledWith(expect.anything(), USER, {
      accountId: ACCOUNT,
      includeMuted: true,
    });

    await listRecurringRoute(request(`/recurring?account_id=${ACCOUNT}&include_muted=1`));
    expect(recurring.listRecurring).toHaveBeenLastCalledWith(expect.anything(), USER, {
      accountId: ACCOUNT,
      includeMuted: true,
    });
  });

  it("forwards bank_account_id and rejects a malformed bank id", async () => {
    const BANK = "22222222-2222-4222-8222-222222222222";
    const response = await listRecurringRoute(
      request(`/recurring?account_id=${ACCOUNT}&bank_account_id=${BANK}`),
    );
    expect(response.status).toBe(200);
    expect(recurring.listRecurring).toHaveBeenLastCalledWith(
      expect.anything(),
      USER,
      expect.objectContaining({ accountId: ACCOUNT, bankAccountId: BANK }),
    );
    recurring.listRecurring.mockClear();
    const bad = await listRecurringRoute(
      request(`/recurring?account_id=${ACCOUNT}&bank_account_id=not-a-uuid`),
    );
    expect(bad.status).toBe(400);
    expect(recurring.listRecurring).not.toHaveBeenCalled();
  });

  it("validates account_id and include_muted before calling the use case", async () => {
    const missing = await listRecurringRoute(request("/recurring"));
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      error: { code: "validation_failed" },
    });
    const malformed = await listRecurringRoute(request("/recurring?account_id=not-a-uuid"));
    expect(malformed.status).toBe(400);
    const badMuted = await listRecurringRoute(
      request(`/recurring?account_id=${ACCOUNT}&include_muted=maybe`),
    );
    expect(badMuted.status).toBe(400);
    expect(recurring.listRecurring).not.toHaveBeenCalled();
  });

  it("confirms or mutes a series with read_write, decoding the path key", async () => {
    const response = await setRecurringRoute(
      request(`/recurring/netflix?account_id=${ACCOUNT}`, "PUT", { status: "confirmed" }),
      params({ seriesKey: "netflix" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ override: overrideView });
    expect(recurring.setRecurringStatus).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      "netflix",
      { status: "confirmed" },
    );

    recurring.setRecurringStatus.mockResolvedValueOnce({
      ...overrideView,
      series_key: "seguro coche",
      status: "muted",
    });
    const encoded = await setRecurringRoute(
      request(`/recurring/seguro%20coche?account_id=${ACCOUNT}`, "PUT", { status: "muted" }),
      params({ seriesKey: "seguro%20coche" }),
    );
    expect(encoded.status).toBe(200);
    expect(recurring.setRecurringStatus).toHaveBeenLastCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      "seguro coche",
      { status: "muted" },
    );
  });

  it("rejects malformed bodies, unknown statuses and missing account before the use case", async () => {
    const badStatus = await setRecurringRoute(
      request(`/recurring/netflix?account_id=${ACCOUNT}`, "PUT", { status: "hidden" }),
      params({ seriesKey: "netflix" }),
    );
    expect(badStatus.status).toBe(400);
    const extra = await setRecurringRoute(
      request(`/recurring/netflix?account_id=${ACCOUNT}`, "PUT", {
        status: "muted",
        extra: true,
      }),
      params({ seriesKey: "netflix" }),
    );
    expect(extra.status).toBe(400);
    const badQuery = await setRecurringRoute(
      request("/recurring/netflix", "PUT", { status: "muted" }),
      params({ seriesKey: "netflix" }),
    );
    expect(badQuery.status).toBe(400);
    expect(recurring.setRecurringStatus).not.toHaveBeenCalled();
  });

  it("propagates authorization and validation errors from the use cases", async () => {
    const { DomainError } = await import("@027apps/core/errors.js");
    recurring.setRecurringStatus.mockRejectedValueOnce(new DomainError("forbidden"));
    const forbidden = await setRecurringRoute(
      request(`/recurring/netflix?account_id=${ACCOUNT}`, "PUT", { status: "muted" }),
      params({ seriesKey: "netflix" }),
    );
    expect(forbidden.status).toBe(403);

    recurring.setRecurringStatus.mockRejectedValueOnce(
      new DomainError("validation_failed", "Invalid recurring series key", {
        reason: "invalid_series_key",
      }),
    );
    const invalid = await setRecurringRoute(
      request(`/recurring/NE TFLIX?account_id=${ACCOUNT}`, "PUT", { status: "muted" }),
      params({ seriesKey: "NE TFLIX" }),
    );
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { reason: "invalid_series_key" } },
    });
  });

  it("restores a series by deleting its override and answers 204", async () => {
    const response = await clearRecurringRoute(
      request(`/recurring/netflix?account_id=${ACCOUNT}`, "DELETE"),
      params({ seriesKey: "netflix" }),
    );
    expect(response.status).toBe(204);
    expect(recurring.clearRecurringStatus).toHaveBeenCalledWith(
      expect.anything(),
      USER,
      ACCOUNT,
      "netflix",
    );
  });
});
