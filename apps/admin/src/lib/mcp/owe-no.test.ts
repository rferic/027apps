import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { GET, POST } from "@/app/api/v1/owe-no/groups/[id]/movements/route";
import { oweNoToolRegistry } from "./owe-no";

/**
 * The OweNo registry must cover the manifest exactly and run the route's own
 * use case. Both facts are asserted against the real routes: the same handler
 * the API serves is imported and called with a fixture caller, so a registry
 * entry that drifted from REST fails here.
 */

const GROUP = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const PARTY = "44444444-4444-4444-8444-444444444444";

const caller: Caller = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["owe-no:read_write"],
  roleCap: "user",
  userId: USER,
};

const domain = vi.hoisted(() => ({
  listMovements: vi.fn(),
  addMovement: vi.fn(),
}));

const infra = vi.hoisted(() => ({ caller: {} as unknown }));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => [
        "expenses:read",
        "expenses:read_write",
        "balances:read",
        "balances:read_write",
      ],
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/owe-no/domain/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/owe-no/domain/service.js")>()),
  listMovements: domain.listMovements,
  addMovement: domain.addMovement,
}));

const MANIFEST = validateManifest(
  JSON.parse(
    readFileSync(new URL("../../../../../packages/owe-no/manifest.json", import.meta.url), "utf8"),
  ),
);

const movement = {
  id: "55555555-5555-4555-8555-555555555555",
  kind: "expense" as const,
  description: "Dinner",
  amount_minor: 3000,
  currency: "EUR",
  paid_by: PARTY,
  occurred_on: "2026-12-01",
  category_id: null,
  created_by: USER,
  shares: [{ memberId: PARTY, amount_minor: 3000 }],
};

const movementBody = {
  kind: "expense" as const,
  description: "Dinner",
  amount_minor: 3000,
  occurred_on: "2026-12-01",
  paid_by: PARTY,
  participants: [{ member_id: PARTY, amount_minor: 3000 }],
};

function context(candidate: Caller) {
  return { caller: candidate, requestId: "req-1", moduleKey: "owe-no" };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = caller;
  domain.listMovements.mockResolvedValue([movement]);
  domain.addMovement.mockResolvedValue(movement);
});

describe("OweNo MCP registry", () => {
  it("covers the manifest's mcp_tools exactly: none missing, none orphaned", () => {
    const declared = MANIFEST.mcp_tools.map((tool) => tool.name).sort();
    expect(Object.keys(oweNoToolRegistry).sort()).toEqual(declared);
  });

  it("advertises every schema as a strict JSON object, as tools/list will", () => {
    for (const [name, entry] of Object.entries(oweNoToolRegistry)) {
      const schema = z.toJSONSchema(entry.schema, { io: "input", unrepresentable: "any" });
      expect(schema, name).toMatchObject({ type: "object", additionalProperties: false });
      expect(entry.schema.safeParse(undefined).success, name).toBe(
        name === "owe_no_list_groups",
      );
    }
  });

  it("reads a movement list with the same answer as GET /movements", async () => {
    const response = await GET(new Request(`http://localhost/api/v1/owe-no/groups/${GROUP}/movements`), {
      params: Promise.resolve({ id: GROUP }),
    });
    expect(response.status).toBe(200);
    const route = await response.json();

    const viaTool = await oweNoToolRegistry.owe_no_list_movements.run(
      { group_id: GROUP, limit: 50 },
      context(caller),
    );

    // Same domain call and same envelope: the tool is the route's use case.
    expect(domain.listMovements).toHaveBeenCalledWith(expect.anything(), USER, GROUP, {
      limit: 50,
    });
    expect(viaTool).toEqual(route);
  });

  it("creates a movement with the same answer as POST /movements", async () => {
    const request = new Request(`http://localhost/api/v1/owe-no/groups/${GROUP}/movements`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": "retry-1" },
      body: JSON.stringify(movementBody),
    });
    const response = await POST(request, { params: Promise.resolve({ id: GROUP }) });
    expect(response.status).toBe(201);
    const route = await response.json();

    const viaTool = await oweNoToolRegistry.owe_no_create_movement.run(
      { group_id: GROUP, ...movementBody, idempotency_key: "retry-1" },
      context(caller),
    );

    const expectedInput = {
      kind: "expense",
      description: "Dinner",
      amount_minor: 3000,
      occurred_on: "2026-12-01",
      paid_by: PARTY,
      participants: [{ memberId: PARTY, amount_minor: 3000 }],
    };
    expect(domain.addMovement).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      USER,
      GROUP,
      expectedInput,
      "retry-1",
    );
    expect(domain.addMovement).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      USER,
      GROUP,
      expectedInput,
      "retry-1",
    );
    expect(viaTool).toEqual(route);
  });
});
