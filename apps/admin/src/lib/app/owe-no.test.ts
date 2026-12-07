import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  oweDeps: vi.fn(),
  listGroups: vi.fn(),
  listMembers: vi.fn(),
  listMovements: vi.fn(),
  balances: vi.fn(),
  addMovement: vi.fn(),
  updateMovement: vi.fn(),
}));

vi.mock("@/lib/owe-no", () => ({ oweDeps: mocks.oweDeps }));
vi.mock("@027apps/owe-no/domain/service.js", () => ({
  listGroups: mocks.listGroups,
  listMembers: mocks.listMembers,
  listMovements: mocks.listMovements,
  balances: mocks.balances,
  addMovement: mocks.addMovement,
  updateMovement: mocks.updateMovement,
}));

import {
  addOweMovement,
  loadOweGroupDetail,
  loadOweGroups,
  updateOweMovement,
} from "./owe-no";

const OWE = { db: {} };

function group(overrides: Record<string, unknown> = {}) {
  return {
    id: "g-1",
    name: "Casa",
    currency: "EUR",
    archived: false,
    created_by: "u-1",
    members: 2,
    role: "active" as const,
    balanceMinor: 1200,
    ...overrides,
  };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.oweDeps.mockResolvedValue({ owe: OWE });
});

describe("loadOweGroups", () => {
  it("reads the caller's groups and drops pending invitations", async () => {
    mocks.listGroups.mockResolvedValue([group(), group({ id: "g-2", role: "invited" })]);

    const groups = await loadOweGroups("u-1");

    expect(groups.map((candidate) => candidate.id)).toEqual(["g-1"]);
    expect(mocks.listGroups).toHaveBeenCalledWith(OWE, "u-1");
  });
});

describe("loadOweGroupDetail", () => {
  it("composes the group, its members, its movements and its balances", async () => {
    const member = {
      id: "m-1",
      display_name: "Ana",
      state: "active" as const,
      user_id: "u-1",
      kind: "user" as const,
      blocked: false,
      email: null,
    };
    const movement = {
      id: "mv-1",
      kind: "expense" as const,
      description: "Supermercado",
      amount_minor: 4815,
      currency: "EUR",
      paid_by: "m-1",
      occurred_on: "2026-12-07",
      category_id: null,
      created_by: "u-1",
      shares: [{ memberId: "m-1", amount_minor: 4815 }],
    };
    const current = new Map([["m-1", 1200]]);
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.listMembers.mockResolvedValue([member]);
    mocks.listMovements.mockResolvedValue([movement]);
    mocks.balances.mockResolvedValue(current);

    const detail = await loadOweGroupDetail("u-1", "g-1");

    expect(detail).toEqual({
      group: group(),
      members: [member],
      movements: [movement],
      balances: current,
    });
    expect(mocks.listMovements).toHaveBeenCalledWith(OWE, "u-1", "g-1", { limit: 200 });
  });

  it("answers null for an unknown group without reading anything else", async () => {
    mocks.listGroups.mockResolvedValue([group()]);

    await expect(loadOweGroupDetail("u-1", "g-unknown")).resolves.toBeNull();
    expect(mocks.listMembers).not.toHaveBeenCalled();
    expect(mocks.listMovements).not.toHaveBeenCalled();
  });

  it("answers null when the caller is only invited", async () => {
    mocks.listGroups.mockResolvedValue([group({ role: "invited" })]);

    await expect(loadOweGroupDetail("u-1", "g-1")).resolves.toBeNull();
  });
});

describe("mutations", () => {
  it("adds a movement on the caller's behalf through the module's use case", async () => {
    const input = {
      kind: "expense" as const,
      description: "Pan",
      amount_minor: 250,
      occurred_on: "2026-12-07",
      paid_by: "m-1",
      participants: [{ memberId: "m-1" }],
    };
    mocks.addMovement.mockResolvedValue({ id: "mv-1" });

    await addOweMovement("u-1", "g-1", input);

    expect(mocks.addMovement).toHaveBeenCalledWith(OWE, "u-1", "g-1", input);
  });

  it("edits a movement with the same dependencies", async () => {
    const input = {
      kind: "expense" as const,
      description: "Pan",
      amount_minor: 250,
      occurred_on: "2026-12-07",
      paid_by: "m-1",
      participants: [{ memberId: "m-1" }],
    };

    await updateOweMovement("u-1", "g-1", "mv-1", input);

    expect(mocks.updateMovement).toHaveBeenCalledWith(OWE, "u-1", "g-1", "mv-1", input);
  });
});
