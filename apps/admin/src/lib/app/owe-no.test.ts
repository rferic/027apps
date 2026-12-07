import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  oweDeps: vi.fn(),
  listGroups: vi.fn(),
  listMembers: vi.fn(),
  listMovements: vi.fn(),
  balances: vi.fn(),
  addMovement: vi.fn(),
  updateMovement: vi.fn(),
  addMember: vi.fn(),
  createCategory: vi.fn(),
  importIdentities: vi.fn(),
  importMappingOptions: vi.fn(),
  listCategories: vi.fn(),
  removeMember: vi.fn(),
  renameGroup: vi.fn(),
  reorderGroups: vi.fn(),
}));

vi.mock("@/lib/owe-no", () => ({ oweDeps: mocks.oweDeps }));
vi.mock("@027apps/owe-no/domain/service.js", () => ({
  listGroups: mocks.listGroups,
  listMembers: mocks.listMembers,
  listMovements: mocks.listMovements,
  balances: mocks.balances,
  addMovement: mocks.addMovement,
  updateMovement: mocks.updateMovement,
  addMember: mocks.addMember,
  createCategory: mocks.createCategory,
  listCategories: mocks.listCategories,
  removeMember: mocks.removeMember,
  renameGroup: mocks.renameGroup,
  reorderGroups: mocks.reorderGroups,
}));
vi.mock("@027apps/owe-no/domain/importer.js", () => ({
  importIdentities: mocks.importIdentities,
  importMappingOptions: mocks.importMappingOptions,
}));

import {
  addOweMember,
  addOweMovement,
  createOweCategory,
  loadOweCategories,
  loadOweGroupDetail,
  loadOweGroupMembers,
  loadOweGroupSettings,
  loadOweGroup,
  loadOweGroups,
  loadOweIdentities,
  loadOweImportMapping,
  renameOweGroup,
  reorderOweGroups,
  revokeOweMember,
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
