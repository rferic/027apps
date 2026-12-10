import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { Caller } from "../../api/types";
import { buildOpenApiDocument } from "../../openapi/generate";

/**
 * The administration catalogue is held to the API it says it reuses: the same
 * operation, the same scope, and one implementation per declared tool. This is
 * the cheap half of ADR 0011 §4.5; the snapshot is the other half
 * (`docs/mcp/admin-catalogue.snapshot.json`, written by the same file's
 * `serializeCatalogue`).
 */

// `createInvitation` returns the invitation token, which the tool must drop
// before the answer exists and before idempotency stores it. Mocking only that
// function keeps every other use case real.
const mocks = vi.hoisted(() => ({ createInvitation: vi.fn() }));
vi.mock("../../invitations/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../invitations/service")>();
  return { ...actual, createInvitation: mocks.createInvitation };
});

import {
  ADMIN_TOOLS,
  adminCatalogueSnapshot,
  adminSpec,
  adminTool,
  adminToolsFor,
  serializeAdminCatalogue,
  type AdminToolDeps,
} from "./catalogue";

const SNAPSHOT_PATH = fileURLToPath(
  new URL("../../../../../docs/mcp/admin-catalogue.snapshot.json", import.meta.url),
);

function serviceKey(roleCap: "admin" | "super_admin", scopes?: string[]): Caller {
  // The ceiling a service key may hold; `effectiveScopes` intersects it.
  const ceiling =
    roleCap === "super_admin"
      ? [
          "modules:read",
          "modules:manage",
          "modules:grant",
          "users:read",
          "invitations:read",
          "invitations:write",
          "settings:read",
          "users:deactivate",
          "maintenance:run",
        ]
      : [
          "modules:read",
          "modules:manage",
          "modules:grant",
          "users:read",
          "invitations:read",
          "invitations:write",
          "settings:read",
        ];
  return {
    kind: "service",
    keyId: `key-${roleCap}`,
    roleCap,
    scopes: scopes ?? ceiling,
  };
}

const names = (tools: readonly { name: string }[]): string[] => tools.map((tool) => tool.name).sort();

describe("administration catalogue", () => {
  it("declares one implementation per tool, with unique names and audit codes", () => {
    for (const tool of ADMIN_TOOLS) {
      expect(tool.run).toBeTypeOf("function");
      expect(tool.name).toMatch(/^admin_[a-z0-9_]+$/);
      expect(tool.action).toMatch(/^[a-z_]+\.[a-z_]+$/);
    }
    expect(names(ADMIN_TOOLS)).toEqual([...new Set(names(ADMIN_TOOLS))].sort());
    const actions = ADMIN_TOOLS.map((tool) => tool.action);
    expect(actions).toEqual([...new Set(actions)]);
  });

  it("matches the committed snapshot, so renaming a published tool is deliberate", () => {
    expect(serializeAdminCatalogue()).toBe(readFileSync(SNAPSHOT_PATH, "utf8"));
    expect(adminCatalogueSnapshot().tools).toHaveLength(ADMIN_TOOLS.length);
  });

  it("reuses an operation of the generated OpenAPI document with exactly its scopes", () => {
    const document = buildOpenApiDocument();
    const paths = document.paths as Record<
      string,
      Record<string, { "x-027-scopes"?: string[] } | undefined>
    >;

    for (const tool of ADMIN_TOOLS) {
      const operation = paths[tool.reuses.path]?.[tool.reuses.method];
      // A tool cannot claim an operation that does not exist.
      expect(operation, `${tool.name} → ${tool.reuses.method} ${tool.reuses.path}`).toBeDefined();
      const declared = operation?.["x-027-scopes"] ?? [];
      expect(declared, `${tool.name} scopes`).toEqual(tool.scope === null ? [] : [tool.scope]);
    }
  });

  it("publishes the full catalogue to a super-admin key", () => {
    expect(names(adminToolsFor(serviceKey("super_admin")))).toEqual(names(ADMIN_TOOLS));
  });

  it("hides the super-admin tools from an admin key", () => {
    const published = names(adminToolsFor(serviceKey("admin")));

    expect(published).not.toContain("admin_maintenance_status");
    expect(published).toContain("admin_list_users");
    expect(adminTool(serviceKey("admin"), "admin_maintenance_status")).toBeUndefined();
    // The tool exists; it is just not this key's to run.
    expect(adminSpec("admin_maintenance_status")).toBeDefined();
  });

  it("loses exactly the tools of a scope the key does not hold", () => {
    const published = names(adminToolsFor(serviceKey("admin", ["modules:read", "users:read"])));

    expect(published).toContain("admin_list_modules");
    expect(published).toContain("admin_get_user");
    // Every `modules:manage` / `modules:grant` / `invitations:*` / `settings:read` tool is gone.
    expect(published).not.toContain("admin_update_module");
    expect(published).not.toContain("admin_revoke_module");
    expect(published).not.toContain("admin_create_invitation");
    expect(published).not.toContain("admin_list_settings");
  });

  it("answers no tool for a credential that is not an instance key", () => {
    const delegated: Caller = {
      kind: "delegated",
      keyId: "key-user",
      roleCap: "admin",
      scopes: ["modules:read", "modules:manage"],
      userId: "u-1",
    };

    expect(adminToolsFor(delegated)).toEqual([]);
  });

  it("never returns the invitation token to the agent, even when the use case does", async () => {
    mocks.createInvitation.mockResolvedValue({
      invitation: { id: "inv-1", email: "a@example.com", name: "Ana" },
      token: "027_inv_secret",
      account_exists: false,
    });
    const tool = adminSpec("admin_create_invitation")!;
    const deps = {
      invitations: {
        db: { query: vi.fn(async () => ({ rows: [] })) },
        auth: { findUserByEmail: async () => null },
      },
      mailer: { sendInvitation: vi.fn(async () => ({ status: "sent" as const })) },
    } as unknown as AdminToolDeps;

    const answer = await tool.run(
      { email: "a@example.com", name: "Ana" },
      { caller: serviceKey("admin"), requestId: "req-1", deps },
    );

    expect(JSON.stringify(answer)).not.toContain("027_inv_secret");
    expect(Object.keys(answer).sort()).toEqual(["account_exists", "email", "invitation"]);
  });
});
