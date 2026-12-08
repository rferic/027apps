import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  oweDeps: vi.fn(),
  listGroups: vi.fn(),
  listMembers: vi.fn(),
  listMovements: vi.fn(),
  balances: vi.fn(),
  addMovement: vi.fn(),
  updateMovement: vi.fn(),
  deleteMovement: vi.fn(),
  addMember: vi.fn(),
  createCategory: vi.fn(),
  createGroup: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  settlementPlan: vi.fn(),
  settleAllBalances: vi.fn(),
  importIdentities: vi.fn(),
  importMappingOptions: vi.fn(),
  groupSummary: vi.fn(),
  listCategories: vi.fn(),
  removeMember: vi.fn(),
  renameGroup: vi.fn(),
  reorderGroups: vi.fn(),
}));

vi.mock("@/lib/owe-no", () => ({ oweDeps: mocks.oweDeps }));
vi.mock("@027apps/owe-no/domain/service.js", () => ({
  OweDomainError: class OweDomainError extends Error {
    constructor(_code: string, message: string) {
      super(message);
      this.name = "OweDomainError";
    }
  },
  listGroups: mocks.listGroups,
  listMembers: mocks.listMembers,
  listMovements: mocks.listMovements,
  balances: mocks.balances,
  addMovement: mocks.addMovement,
  updateMovement: mocks.updateMovement,
  deleteMovement: mocks.deleteMovement,
  addMember: mocks.addMember,
  createCategory: mocks.createCategory,
  createGroup: mocks.createGroup,
  acceptInvitation: mocks.acceptInvitation,
  declineInvitation: mocks.declineInvitation,
  settlementPlan: mocks.settlementPlan,
  settleAllBalances: mocks.settleAllBalances,
  listCategories: mocks.listCategories,
  removeMember: mocks.removeMember,
  renameGroup: mocks.renameGroup,
  reorderGroups: mocks.reorderGroups,
}));
vi.mock("@027apps/owe-no/domain/importer.js", () => ({
  importIdentities: mocks.importIdentities,
  importMappingOptions: mocks.importMappingOptions,
}));
vi.mock("@027apps/owe-no/domain/summary.js", () => ({ groupSummary: mocks.groupSummary }));

import {
  OWE_MOVEMENTS_PAGE,
  acceptOweInvitation,
  addOweMember,
  addOweMovement,
  addOweSettlement,
  createOweCategory,
  createOweGroup,
  declineOweInvitation,
  deleteOweMovement,
  loadOweCategories,
  loadOweGroupDetail,
  loadOweGroupMembers,
  loadOweGroupSettings,
  loadOweGroup,
  loadOweGroups,
  loadOweIdentities,
  loadOweHomeSummary,
  loadOweImportMapping,
  loadOweMonthTotal,
  loadOweSummary,
  loadOweSettlement,
  oweHomeSummary,
  renameOweGroup,
  reorderOweGroups,
  revokeOweMember,
  settleOweAll,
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
  it("reads the caller's groups with the invitations still to answer", async () => {
    mocks.listGroups.mockResolvedValue([group(), group({ id: "g-2", role: "invited" })]);

    const groups = await loadOweGroups("u-1");

    expect(groups.map((candidate) => candidate.id)).toEqual(["g-1", "g-2"]);
    expect(groups[1].role).toBe("invited");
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
      movementsHasMore: false,
    });
    expect(mocks.listMovements).toHaveBeenCalledWith(OWE, "u-1", "g-1", {
      limit: OWE_MOVEMENTS_PAGE + 1,
      offset: 0,
    });
  });

  it("asks for an older page and reports whether another follows", async () => {
    const member = {
      id: "m-1",
      display_name: "Ana",
      state: "active" as const,
      user_id: "u-1",
      kind: "user" as const,
      blocked: false,
      email: null,
    };
    const rows = Array.from({ length: OWE_MOVEMENTS_PAGE + 1 }, (_, index) => ({
      id: `mv-${index}`,
      kind: "expense" as const,
      description: "Pan",
      amount_minor: 100,
      currency: "EUR",
      paid_by: "m-1",
      occurred_on: "2026-12-07",
      category_id: null,
      created_by: "u-1",
      shares: [{ memberId: "m-1", amount_minor: 100 }],
    }));
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.listMembers.mockResolvedValue([member]);
    mocks.listMovements.mockResolvedValue(rows);
    mocks.balances.mockResolvedValue(new Map());

    const detail = await loadOweGroupDetail("u-1", "g-1", { offset: 50 });

    expect(mocks.listMovements).toHaveBeenCalledWith(OWE, "u-1", "g-1", {
      limit: OWE_MOVEMENTS_PAGE + 1,
      offset: 50,
    });
    // The extra row only proves the next page exists; it is not shown.
    expect(detail?.movements).toHaveLength(OWE_MOVEMENTS_PAGE);
    expect(detail?.movementsHasMore).toBe(true);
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

    await addOweMovement("u-1", "g-1", input, "expense-key");

    expect(mocks.addMovement).toHaveBeenCalledWith(OWE, "u-1", "g-1", input, "expense-key");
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

describe("members and settings data", () => {
  it("composes the group, its members and its balances", async () => {
    const member = {
      id: "m-1",
      display_name: "Ana",
      state: "active" as const,
      user_id: "u-1",
      kind: "user" as const,
      blocked: false,
      email: null,
    };
    const current = new Map([["m-1", 0]]);
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.listMembers.mockResolvedValue([member]);
    mocks.balances.mockResolvedValue(current);

    await expect(loadOweGroupMembers("u-1", "g-1")).resolves.toEqual({
      group: group(),
      members: [member],
      balances: current,
    });
    expect(mocks.listMovements).not.toHaveBeenCalled();
    expect(mocks.listMembers).toHaveBeenCalledWith(OWE, "u-1", "g-1");
    expect(mocks.balances).toHaveBeenCalledWith(OWE, "u-1", "g-1");
  });

  it("answers null for a group the caller cannot read", async () => {
    mocks.listGroups.mockResolvedValue([group({ role: "invited" })]);

    await expect(loadOweGroupMembers("u-1", "g-1")).resolves.toBeNull();
    expect(mocks.listMembers).not.toHaveBeenCalled();
  });

  it("reads the categories with the same group", async () => {
    const categories = [{ id: "c-1", name: "Casa", archived: false }];
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.listCategories.mockResolvedValue(categories);

    await expect(loadOweGroupSettings("u-1", "g-1")).resolves.toEqual({
      group: group(),
      categories,
    });
  });

  it("reads the categories on their own and the invitable accounts", async () => {
    const categories = [{ id: "c-1", name: "Casa", archived: false }];
    const identities = [{ id: "u-2", display_name: "Luis", email: "luis@example.com" }];
    mocks.listCategories.mockResolvedValue(categories);
    mocks.importIdentities.mockResolvedValue(identities);

    await expect(loadOweCategories("u-1", "g-1")).resolves.toEqual(categories);
    await expect(loadOweIdentities("u-1", "g-1")).resolves.toEqual(identities);
    expect(mocks.listCategories).toHaveBeenCalledWith(OWE, "u-1", "g-1");
    expect(mocks.importIdentities).toHaveBeenCalledWith(OWE, "u-1", "g-1");
  });

  it("reads one readable group and the import's mapping options", async () => {
    const mapping = [
      { id: "m-1", display_name: "Ana", kind: "member" as const, email: null },
      { id: "u-2", display_name: "Luis", kind: "account" as const, email: null },
    ];
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.importMappingOptions.mockResolvedValue(mapping);

    await expect(loadOweGroup("u-1", "g-1")).resolves.toEqual(group());
    await expect(loadOweImportMapping("u-1", "g-1")).resolves.toEqual(mapping);
    expect(mocks.importMappingOptions).toHaveBeenCalledWith(OWE, "u-1", "g-1");
  });

  it("never reads a group the caller only has an invitation to", async () => {
    mocks.listGroups.mockResolvedValue([group({ role: "invited" })]);

    await expect(loadOweGroup("u-1", "g-1")).resolves.toBeNull();
  });
});

describe("members and settings writes", () => {
  it("saves the caller's order through the module's use case", async () => {
    mocks.reorderGroups.mockResolvedValue([group()]);

    await reorderOweGroups("u-1", ["g-2", "g-1"]);

    expect(mocks.reorderGroups).toHaveBeenCalledWith(OWE, "u-1", ["g-2", "g-1"]);
  });

  it("renames the group without touching the emoji in its name", async () => {
    mocks.renameGroup.mockResolvedValue(group({ name: "🏠 Casa" }));

    const renamed = await renameOweGroup("u-1", "g-1", "🏠 Casa");

    expect(mocks.renameGroup).toHaveBeenCalledWith(OWE, "u-1", "g-1", "🏠 Casa");
    expect(renamed.name).toBe("🏠 Casa");
  });

  it("invites an account or adds a name without one", async () => {
    mocks.addMember.mockResolvedValue({ id: "m-2" });

    await addOweMember("u-1", "g-1", { displayName: "Luis", inviteeId: "u-2" });
    await addOweMember("u-1", "g-1", { displayName: "Marta" });

    expect(mocks.addMember).toHaveBeenNthCalledWith(1, OWE, "u-1", "g-1", {
      displayName: "Luis",
      inviteeId: "u-2",
    });
    expect(mocks.addMember).toHaveBeenNthCalledWith(2, OWE, "u-1", "g-1", {
      displayName: "Marta",
    });
  });

  it("revokes access in ghost mode, which keeps the expenses", async () => {
    mocks.removeMember.mockResolvedValue(undefined);

    await revokeOweMember("u-1", "g-1", "m-2");

    expect(mocks.removeMember).toHaveBeenCalledWith(OWE, "u-1", "g-1", "m-2", "ghost");
  });

  it("creates a category through the use case and returns it", async () => {
    const created = { id: "c-2", name: "Regalos", archived: false };
    mocks.createCategory.mockResolvedValue(created);

    await expect(createOweCategory("u-1", "g-1", "Regalos")).resolves.toEqual(created);
    expect(mocks.createCategory).toHaveBeenCalledWith(OWE, "u-1", "g-1", "Regalos");
  });
});

describe("groups and invitations", () => {
  it("creates a group from /app with the same input as the app", async () => {
    const created = group({ name: "🏠 Casa", currency: "EUR" });
    mocks.createGroup.mockResolvedValue(created);

    await expect(
      createOweGroup("u-1", { name: "🏠 Casa", currency: "EUR", locale: "es" }),
    ).resolves.toEqual(created);
    expect(mocks.createGroup).toHaveBeenCalledWith(OWE, "u-1", {
      name: "🏠 Casa",
      currency: "EUR",
      locale: "es",
    });
  });

  it("accepts and declines an invitation through the use cases", async () => {
    mocks.acceptInvitation.mockResolvedValue(undefined);
    mocks.declineInvitation.mockResolvedValue(undefined);

    await acceptOweInvitation("u-1", "g-2");
    await declineOweInvitation("u-1", "g-2");

    expect(mocks.acceptInvitation).toHaveBeenCalledWith(OWE, "u-1", "g-2");
    expect(mocks.declineInvitation).toHaveBeenCalledWith(OWE, "u-1", "g-2");
  });
});

describe("payments, settlement and deletion", () => {
  it("records a manual payment as one settlement with its idempotency key", async () => {
    mocks.addMovement.mockResolvedValue({ id: "mv-pay" });

    await addOweSettlement(
      "u-1",
      "g-1",
      {
        from: "m-ana",
        to: "m-luis",
        amountMinor: 2000,
        description: "Settle up",
        occurredOn: "2026-12-08",
      },
      "pay-key",
    );

    expect(mocks.addMovement).toHaveBeenCalledWith(
      OWE,
      "u-1",
      "g-1",
      {
        kind: "settlement",
        description: "Settle up",
        amount_minor: 2000,
        occurred_on: "2026-12-08",
        paid_by: "m-ana",
        category_id: null,
        participants: [{ memberId: "m-luis", amount_minor: 2000 }],
      },
      "pay-key",
    );
  });

  it("delegates settle-all to the domain with the creator's key and the confirmed plan", async () => {
    mocks.listGroups.mockResolvedValue([group({ created_by: "u-1" })]);
    mocks.settleAllBalances.mockResolvedValue([]);
    const expected = [{ from: "m-ana", to: "m-luis", amount_minor: 1200 }];

    await settleOweAll(
      "u-1",
      "g-1",
      { description: "Settle up", occurredOn: "2026-12-08", expected },
      "settle-key",
    );

    expect(mocks.settleAllBalances).toHaveBeenCalledWith(
      OWE,
      "u-1",
      "g-1",
      { description: "Settle up", occurred_on: "2026-12-08", expected },
      "settle-key",
    );
    expect(mocks.addMovement).not.toHaveBeenCalled();
  });

  it("refuses settle-all to a member who is not the creator", async () => {
    mocks.listGroups.mockResolvedValue([group({ created_by: "u-other" })]);

    await expect(
      settleOweAll(
        "u-1",
        "g-1",
        {
          description: "Settle up",
          occurredOn: "2026-12-08",
          expected: [{ from: "m-ana", to: "m-luis", amount_minor: 1200 }],
        },
        "settle-key",
      ),
    ).rejects.toThrow(/only the creator/);
    expect(mocks.settleAllBalances).not.toHaveBeenCalled();
  });

  it("reads the settlement plan through the use case", async () => {
    const plan = {
      transfers: [{ from: "m-ana", to: "m-luis", amount_minor: 1200 }],
      exact: true,
    };
    mocks.settlementPlan.mockResolvedValue(plan);

    await expect(loadOweSettlement("u-1", "g-1")).resolves.toEqual(plan);
    expect(mocks.settlementPlan).toHaveBeenCalledWith(OWE, "u-1", "g-1");
  });

  it("soft-deletes a movement through the use case", async () => {
    mocks.deleteMovement.mockResolvedValue(undefined);

    await deleteOweMovement("u-1", "g-1", "mv-1");

    expect(mocks.deleteMovement).toHaveBeenCalledWith(OWE, "u-1", "g-1", "mv-1");
  });
});

describe("oweHomeSummary", () => {
  it("keeps each currency apart and splits what is owed from what is owed to you", () => {
    const summary = oweHomeSummary(
      [
        group({ balanceMinor: 1200 }),
        group({ id: "g-2", name: "Viaje", currency: "GBP", balanceMinor: -500 }),
        group({ id: "g-3", name: "Taller", balanceMinor: -700 }),
      ],
      [],
    );

    expect(summary.totals).toEqual([
      { currency: "EUR", netMinor: 500, owedToYouMinor: 1200, youOweMinor: 700 },
      { currency: "GBP", netMinor: -500, owedToYouMinor: 0, youOweMinor: 500 },
    ]);
    expect(summary.groups.map((row) => [row.name, row.currency, row.amountMinor])).toEqual([
      ["Casa", "EUR", 1200],
      ["Viaje", "GBP", -500],
      ["Taller", "EUR", -700],
    ]);
  });

  it("takes the newest movement of every group as the activity line", () => {
    const movement = (description: string, occurred_on: string, groupName: string) => ({
      id: description,
      kind: "expense" as const,
      description,
      amount_minor: 4815,
      currency: "EUR",
      paid_by: "m-1",
      occurred_on,
      category_id: null,
      created_by: "u-1",
      shares: [],
      groupName,
    });

    const summary = oweHomeSummary(
      [group()],
      [
        movement("Pan", "2026-12-05", "Casa"),
        movement("Supermercado", "2026-12-07", "Casa"),
        movement("Gasolina", "2026-12-06", "Viaje"),
      ],
    );

    expect(summary.last).toEqual({
      groupName: "Casa",
      description: "Supermercado",
      currency: "EUR",
      amountMinor: 4815,
    });
  });

  it("has no activity line and no totals when the caller has no group", () => {
    expect(oweHomeSummary([], [])).toEqual({ totals: [], groups: [], last: null });
  });
});

describe("loadOweHomeSummary", () => {
  it("reads only active groups, one newest movement each", async () => {
    mocks.listGroups.mockResolvedValue([
      group(),
      group({ id: "g-inv", role: "invited", balanceMinor: 0 }),
    ]);
    mocks.listMovements.mockResolvedValue([
      {
        id: "mv-1",
        kind: "expense",
        description: "Supermercado",
        amount_minor: 4815,
        currency: "EUR",
        paid_by: "m-1",
        occurred_on: "2026-12-07",
        category_id: null,
        created_by: "u-1",
        shares: [],
      },
    ]);

    const summary = await loadOweHomeSummary("u-1");

    expect(mocks.listMovements).toHaveBeenCalledTimes(1);
    expect(mocks.listMovements).toHaveBeenCalledWith(OWE, "u-1", "g-1", { limit: 1 });
    expect(summary.groups).toHaveLength(1);
    expect(summary.last?.description).toBe("Supermercado");
  });
});

describe("loadOweMonthTotal", () => {
  it("reads the month total from the same summary the panel paints", async () => {
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.groupSummary.mockResolvedValue({ month_total: 12345 });

    await expect(loadOweMonthTotal("u-1", "g-1")).resolves.toBe(12345);
    expect(mocks.groupSummary).toHaveBeenCalledWith(OWE, "g-1");
  });

  it("does not read a group the caller is not an active member of", async () => {
    mocks.listGroups.mockResolvedValue([group({ role: "invited" })]);

    await expect(loadOweMonthTotal("u-1", "g-1")).resolves.toBeNull();
    expect(mocks.groupSummary).not.toHaveBeenCalled();
  });
});

describe("loadOweSummary", () => {
  it("reads the server aggregate and the plan's pending transfers", async () => {
    const serverSummary = { month_total: 12345, people_totals: [] };
    mocks.listGroups.mockResolvedValue([group()]);
    mocks.groupSummary.mockResolvedValue(serverSummary);
    mocks.settlementPlan.mockResolvedValue({
      exact: true,
      transfers: [
        { from: "m-1", to: "m-2", amount_minor: 500 },
        { from: "m-2", to: "m-3", amount_minor: 300 },
      ],
    });

    await expect(loadOweSummary("u-1", "g-1")).resolves.toEqual({
      summary: serverSummary,
      settlementCount: 2,
    });
    expect(mocks.groupSummary).toHaveBeenCalledWith(OWE, "g-1");
    expect(mocks.settlementPlan).toHaveBeenCalledWith(OWE, "u-1", "g-1");
  });

  it("answers null without reading a group the caller cannot open", async () => {
    mocks.listGroups.mockResolvedValue([group({ role: "invited" })]);

    await expect(loadOweSummary("u-1", "g-1")).resolves.toBeNull();
    expect(mocks.groupSummary).not.toHaveBeenCalled();
    expect(mocks.settlementPlan).not.toHaveBeenCalled();
  });
});
