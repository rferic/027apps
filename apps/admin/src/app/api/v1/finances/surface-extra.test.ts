import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { GET as listEnvelopes } from "./envelopes/route";
import { GET as listMovementsRoute } from "./movements/route";
import { GET as reportRoute } from "./report/route";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));
const movements = vi.hoisted(() => ({
  listImportOptions: vi.fn(),
  listMovements: vi.fn(),
}));
const report = vi.hoisted(() => ({ buildReport: vi.fn() }));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) }, encryption: null },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/finanzas/movements.js", () => movements);
vi.mock("@027apps/finanzas/report-detail.js", () => report);

function request(path: string): Request {
  return new Request(`http://localhost/api/v1/finances${path}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finanzas:read", "finanzas:read_write"];
  movements.listImportOptions.mockResolvedValue({
    accounts: [
      {
        id: ACCOUNT,
        name: "Familia",
        base_currency: "EUR",
        role: "owner",
        bank_accounts: [
          { id: BANK, name: "Nómina", institution: null, kind: "checking", currency: "EUR", iban_last4: "4821" },
        ],
      },
    ],
    envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }],
  });
  movements.listMovements.mockResolvedValue({ movements: [], total: 0, totals: [] });
  report.buildReport.mockResolvedValue({
    account_id: ACCOUNT,
    currency: "EUR",
    from: "2026-01-01",
    to: "2026-12-31",
    group_by: "envelope",
    year: 2026,
    personal_total_minor: 0,
    income_total_minor: 0,
    internal_total_minor: 0,
    banca_total_minor: 0,
    work_total_minor: 0,
    by_envelope: [],
    by_category: [],
    by_beneficiary: [],
    yearly: { year: 2026, envelopes: [] },
    work: { total_minor: 0, by_category: [], by_reimbursable: { yes: 0, pending: 0, no: 0 }, refunds_minor: 0 },
    banca: { total_minor: 0, by_category: [] },
    internal: { total_minor: 0, by_category: [] },
  });
});

describe("GET /finances/envelopes", () => {
  it("requires finanzas:read and returns the active envelopes", async () => {
    infra.scopes = null;
    expect((await listEnvelopes(request("/envelopes"))).status).toBe(403);
    expect(movements.listImportOptions).not.toHaveBeenCalled();

    infra.scopes = ["finanzas:read"];
    const response = await listEnvelopes(request("/envelopes"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }],
    });
  });
});

describe("GET /finances/movements", () => {
  it("passes filters, repeated categories and pagination to listMovements", async () => {
    const response = await listMovementsRoute(
      request(
        `/movements?account_id=${ACCOUNT}&from=2026-11-01&to=2026-11-30` +
          `&category=food.groceries,vehicle.fuel&category=food.cafes` +
          `&nature=one_off&recurring=no&cost_type=variable&beneficiary=household` +
          `&reimbursable=no&envelope_id=${ENVELOPE}&limit=50&offset=100`,
      ),
    );
    expect(response.status).toBe(200);
    expect(movements.listMovements).toHaveBeenCalledWith(expect.anything(), session.userId, {
      accountId: ACCOUNT,
      from: "2026-11-01",
      to: "2026-11-30",
      categories: ["food.groceries", "vehicle.fuel", "food.cafes"],
      nature: "one_off",
      recurring: "no",
      costType: "variable",
      beneficiary: "household",
      reimbursable: "no",
      envelopeId: ENVELOPE,
      noEnvelope: false,
      limit: 50,
      offset: 100,
    });
  });

  it("supports the no-envelope filter", async () => {
    const response = await listMovementsRoute(request("/movements?no_envelope=true"));
    expect(response.status).toBe(200);
    expect(movements.listMovements).toHaveBeenCalledWith(
      expect.anything(),
      session.userId,
      expect.objectContaining({ noEnvelope: true }),
    );
  });

  it("rejects invalid filters and reversed ranges before calling the module", async () => {
    for (const path of [
      "/movements?from=2026-13-01",
      "/movements?nature=nope",
      "/movements?envelope_id=not-a-uuid",
      "/movements?from=2026-12-01&to=2026-11-01",
      "/movements?limit=500",
    ]) {
      const response = await listMovementsRoute(request(path));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "validation_failed" },
      });
    }
    expect(movements.listMovements).not.toHaveBeenCalled();
  });
});

describe("GET /finances/report", () => {
  it("passes the range, filters and request locale to buildReport", async () => {
    const response = await reportRoute(
      new Request(
        `http://localhost/api/v1/finances/report?account_id=${ACCOUNT}` +
          `&from=2026-01-01&to=2026-12-31&year=2026&group_by=category` +
          `&category=food.groceries,food.restaurants&beneficiary=children&envelope_id=${ENVELOPE}&locale=es`,
        { headers: { "accept-language": "es-ES,es;q=0.9" } },
      ),
    );
    expect(response.status).toBe(200);
    expect(report.buildReport).toHaveBeenCalledWith(expect.anything(), session.userId, {
      accountId: ACCOUNT,
      from: "2026-01-01",
      to: "2026-12-31",
      year: 2026,
      groupBy: "category",
      categoryKeys: ["food.groceries", "food.restaurants"],
      nature: null,
      recurring: null,
      costType: null,
      beneficiary: "children",
      reimbursable: null,
      envelopeId: ENVELOPE,
      locale: "es",
    });
  });

  it("requires account_id, from and to and validates the group_by", async () => {
    for (const path of [
      "/report",
      `/report?account_id=${ACCOUNT}&from=2026-01-01`,
      `/report?account_id=${ACCOUNT}&from=2026-01-01&to=2026-12-31&group_by=month`,
    ]) {
      const response = await reportRoute(request(path));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "validation_failed" },
      });
    }
    expect(report.buildReport).not.toHaveBeenCalled();
  });
});
