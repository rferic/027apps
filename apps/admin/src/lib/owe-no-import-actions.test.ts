import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePanel: vi.fn(),
  importMappingOptions: vi.fn(),
}));

vi.mock("@/lib/panel-guard", () => ({ requirePanel: mocks.requirePanel }));
vi.mock("@/lib/owe-no", () => ({ oweDeps: async () => ({ owe: { db: {} } }) }));
vi.mock("@027apps/owe-no/domain/importer.js", () => ({
  importMappingOptions: mocks.importMappingOptions,
  previewImport: vi.fn(),
  commitImport: vi.fn(),
}));
vi.mock("@027apps/owe-no/domain/service.js", () => ({
  OweDomainError: class OweDomainError extends Error {},
}));

import { importIdentitiesAction } from "./owe-no-import-actions";

/**
 * The wizard's only server action left: the directory of members and accounts
 * the mapping step chooses from. The uploads moved to a route handler because a
 * server action caps the body at 1 MB (backlog entry 1); this one carries no
 * CSV. It still refuses a caller the panel does not let in.
 */
describe("import identities action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePanel.mockResolvedValue({ user: { id: "admin-1", role: "admin" } });
    mocks.importMappingOptions.mockResolvedValue([
      { id: "m-1", display_name: "Ana", kind: "member", email: null },
    ]);
  });

  it("returns the group's members and accounts to an admin", async () => {
    const result = await importIdentitiesAction("group-1");

    expect(result).toMatchObject({
      ok: true,
      identities: [{ id: "m-1", display_name: "Ana", kind: "member" }],
    });
    expect(mocks.importMappingOptions).toHaveBeenCalledWith({ db: {} }, "admin-1", "group-1");
  });

  it("answers a code instead of the directory when the role is denied", async () => {
    mocks.requirePanel.mockResolvedValue({ denied: true, user: { id: "u-1" } });

    await expect(importIdentitiesAction("group-1")).resolves.toEqual({
      ok: false,
      code: "failed",
    });
    expect(mocks.importMappingOptions).not.toHaveBeenCalled();
  });
});
