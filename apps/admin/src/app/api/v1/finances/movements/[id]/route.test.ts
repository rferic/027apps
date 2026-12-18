import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

const MOVEMENT = "44444444-4444-4444-8444-444444444444";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const movements = vi.hoisted(() => ({ correctMovement: vi.fn() }));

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
  return { ...actual, correctMovement: movements.correctMovement };
});

import { PATCH as correctMovementRoute } from "./route";

const corrected = {
  id: MOVEMENT,
  import_id: null,
  account_id: ACCOUNT,
  bank_account_id: BANK,
  occurred_on: "2026-11-03",
  amount_minor: -4250,
  currency: "EUR",
  concept: "COMPRA MERCADONA",
  normalized_concept: "mercadona",
  category_key: "vehicle.fuel",
  nature: "one_off",
  recurring: "no",
  cost_type: "variable",
  beneficiary: "household",
  reimbursable: "no",
  envelope_id: null,
  matched_rule_id: null,
  occurrence: 1,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-14T10:00:00.000Z",
};

function patchRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/v1/finances/movements/${MOVEMENT}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function params(value: Record<string, string>): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id: value.id ?? "" }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  movements.correctMovement.mockResolvedValue(corrected);
});

describe("PATCH /finances/movements/{id}", () => {
  it("requires finances:read_write and never calls the use case without it", async () => {
    infra.caller = { kind: "anon" };
    const anonymous = await correctMovementRoute(
      patchRequest({ category_key: "vehicle.fuel" }, { "idempotency-key": "key-1" }),
      params({ id: MOVEMENT }),
    );
    expect(anonymous.status).toBe(401);
    expect(movements.correctMovement).not.toHaveBeenCalled();

    infra.caller = session;
    infra.scopes = ["finances:read"];
    const readOnly = await correctMovementRoute(
      patchRequest({ category_key: "vehicle.fuel" }, { "idempotency-key": "key-1" }),
      params({ id: MOVEMENT }),
    );
    expect(readOnly.status).toBe(403);
    await expect(readOnly.json()).resolves.toMatchObject({
      error: { code: "insufficient_scope" },
    });
    expect(movements.correctMovement).not.toHaveBeenCalled();
  });

  it("corrects the classification under read_write with the door envelope", async () => {
    const body = {
      category_key: "vehicle.fuel",
      beneficiary: "children",
      envelope_id: null,
    };
    const response = await correctMovementRoute(
      patchRequest(body, { "idempotency-key": "key-1" }),
      params({ id: MOVEMENT }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    await expect(response.json()).resolves.toEqual({ movement: corrected });
    expect(movements.correctMovement).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      MOVEMENT,
      body,
      { idempotencyKey: "key-1" },
    );
  });

  it("requires Idempotency-Key and rejects fields outside classification", async () => {
    const missingKey = await correctMovementRoute(
      patchRequest({ category_key: "vehicle.fuel" }),
      params({ id: MOVEMENT }),
    );
    expect(missingKey.status).toBe(400);
    await expect(missingKey.json()).resolves.toMatchObject({
      error: { code: "validation_failed" },
    });

    const extraField = await correctMovementRoute(
      patchRequest(
        { category_key: "vehicle.fuel", amount_minor: 100 },
        { "idempotency-key": "key-1" },
      ),
      params({ id: MOVEMENT }),
    );
    expect(extraField.status).toBe(400);
    await expect(extraField.json()).resolves.toMatchObject({
      error: { code: "validation_failed" },
    });
    expect(movements.correctMovement).not.toHaveBeenCalled();
  });
});
