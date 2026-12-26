import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import {
  GET as listEnvelopes,
  PATCH as updateEnvelopeRoute,
  POST as createEnvelopeRoute,
} from "./envelopes/route";
import { GET as listMovementsRoute } from "./movements/route";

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
const envelopes = vi.hoisted(() => ({
  createEnvelope: vi.fn(),
  updateEnvelope: vi.fn(),
}));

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

vi.mock("@027apps/finances/movements.js", () => movements);
vi.mock("@027apps/finances/envelopes.js", () => ({
  ...envelopes,
  ENVELOPE_COLOR_SLOTS: ["teal", "indigo", "violet", "amber", "rose", "emerald", "sky", "slate"],
}));

function request(
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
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
  envelopes.createEnvelope.mockResolvedValue({
    id: ENVELOPE,
    account_id: ACCOUNT,
    name: "Casa",
    color_slot: "teal",
  });
  envelopes.updateEnvelope.mockResolvedValue({
    id: ENVELOPE,
    account_id: ACCOUNT,
    name: "Coche",
    color_slot: "amber",
  });
});

describe("GET /finances/envelopes", () => {
  it("requires finances:read and returns the active envelopes", async () => {
    infra.scopes = null;
    expect((await listEnvelopes(request("/envelopes"))).status).toBe(403);
    expect(movements.listImportOptions).not.toHaveBeenCalled();

    infra.scopes = ["finances:read"];
    const response = await listEnvelopes(request("/envelopes"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }],
    });
  });
});

describe("POST and PATCH /finances/envelopes", () => {
  it("requires read_write plus Idempotency-Key and validates the body", async () => {
    infra.scopes = null;
    expect(
      (
        await createEnvelopeRoute(
          request("/envelopes", "POST", { account_id: ACCOUNT, name: "Casa" }, { "idempotency-key": "k1" }),
        )
      ).status,
    ).toBe(403);
    infra.scopes = ["finances:read"];
    expect(
      (
        await updateEnvelopeRoute(
          request("/envelopes", "PATCH", { id: ENVELOPE, name: "Coche" }, { "idempotency-key": "k1" }),
        )
      ).status,
    ).toBe(403);
    expect(envelopes.createEnvelope).not.toHaveBeenCalled();
    expect(envelopes.updateEnvelope).not.toHaveBeenCalled();

    infra.scopes = ["finances:read", "finances:read_write"];
    const missingKey = await createEnvelopeRoute(
      request("/envelopes", "POST", { account_id: ACCOUNT, name: "Casa" }),
    );
    expect(missingKey.status).toBe(400);
    const invalid = await createEnvelopeRoute(
      request(
        "/envelopes",
        "POST",
        { account_id: ACCOUNT, name: "", color_slot: "cyan" },
        { "idempotency-key": "k1" },
      ),
    );
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toMatchObject({
      error: {
        code: "validation_failed",
        details: { fieldErrors: { name: expect.any(Array), color_slot: expect.any(Array) } },
      },
    });
    const emptyPatch = await updateEnvelopeRoute(
      request("/envelopes", "PATCH", { id: ENVELOPE }, { "idempotency-key": "k1" }),
    );
    expect(emptyPatch.status).toBe(400);
    expect(envelopes.createEnvelope).not.toHaveBeenCalled();
    expect(envelopes.updateEnvelope).not.toHaveBeenCalled();
  });

  it("creates with 201 and edits with 200 through the module use cases", async () => {
    const created = await createEnvelopeRoute(
      request(
        "/envelopes",
        "POST",
        { account_id: ACCOUNT, name: "Casa", color_slot: "teal" },
        { "idempotency-key": "k-create" },
      ),
    );
    expect(created.status).toBe(201);
    await expect(created.json()).resolves.toEqual({
      envelope: { id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" },
    });
    expect(envelopes.createEnvelope).toHaveBeenCalledWith(
      expect.anything(),
      session.userId,
      { account_id: ACCOUNT, name: "Casa", color_slot: "teal" },
      { idempotencyKey: "k-create" },
    );

    const updated = await updateEnvelopeRoute(
      request(
        "/envelopes",
        "PATCH",
        { id: ENVELOPE, name: "Coche", color_slot: "amber" },
        { "idempotency-key": "k-update" },
      ),
    );
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toEqual({
      envelope: { id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "amber" },
    });
    expect(envelopes.updateEnvelope).toHaveBeenCalledWith(
      expect.anything(),
      session.userId,
      { id: ENVELOPE, name: "Coche", color_slot: "amber" },
      { idempotencyKey: "k-update" },
    );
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
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(movements.listMovements).toHaveBeenCalledWith(expect.anything(), session.userId, {
      accountId: ACCOUNT,
      bankAccountId: null,
      from: "2026-11-01",
      to: "2026-11-30",
      concept: null,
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

  it("forwards bank_account_id and rejects a malformed one", async () => {
    const BANK = "22222222-2222-4222-8222-222222222222";
    const response = await listMovementsRoute(
      request(`/movements?account_id=${ACCOUNT}&bank_account_id=${BANK}`),
    );
    expect(response.status).toBe(200);
    expect(movements.listMovements).toHaveBeenLastCalledWith(
      expect.anything(),
      session.userId,
      expect.objectContaining({ accountId: ACCOUNT, bankAccountId: BANK }),
    );
    movements.listMovements.mockClear();
    const bad = await listMovementsRoute(request(`/movements?bank_account_id=not-a-uuid`));
    expect(bad.status).toBe(400);
    expect(movements.listMovements).not.toHaveBeenCalled();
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
