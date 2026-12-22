import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "@027apps/core/modules/manifest.js";

const requirePanelMock = vi.fn();
const loadModuleDetailMock = vi.fn();
const loadModuleSettingsMock = vi.fn();
const loadModuleGrantsMock = vi.fn();
const loadModuleJobRunsMock = vi.fn();
const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

const loadModuleManifestMock = vi.fn(async (_key: string): Promise<unknown> => null);
const loadAiConnectorsMock = vi.fn();

vi.mock("@/lib/module-manifests", () => ({
  loadModuleManifest: (key: string) => loadModuleManifestMock(key),
}));

vi.mock("@/lib/ai-connectors", () => ({
  loadAiConnectors: () => loadAiConnectorsMock(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));

vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (min: string) => requirePanelMock(min),
}));

vi.mock("@/lib/panel-i18n", () => ({
  loadPanelMessages: async () => ({}),
}));

vi.mock("@/lib/panel-settings", () => ({
  loadPanelTimeZone: async () => "UTC",
}));

vi.mock("@/lib/module-messages", () => ({
  loadModuleMessages: async () => ({}),
}));

vi.mock("@/lib/panel-modules", () => ({
  loadModuleDetail: (key: string, locale?: string) => loadModuleDetailMock(key, locale),
  loadModuleSettings: (key: string) => loadModuleSettingsMock(key),
  loadModuleGrants: (key: string) => loadModuleGrantsMock(key),
  loadModuleJobRuns: (key: string) => loadModuleJobRunsMock(key),
}));

vi.mock("@/app/(auth)/actions", () => ({
  signOutAction: "sign-out",
}));

import ModuleSettingsPage, { instant } from "./page";

const MODULE = {
  key: "inventory",
  name: "Inventory",
  default_name: "Inventory",
  public_names: {},
  version: "1.0.0",
  state: "active" as const,
  is_public: false,
  delegable: false,
  mcp_exposed: "read" as const,
  manifest_digest: "d".repeat(64),
  installed_at: "2026-10-01T10:00:00.000Z",
  updated_at: "2026-10-02T10:00:00.000Z",
};

const SETTING = {
  category_key: "inventory",
  key: "inventory.low_stock_threshold",
  label: "Low stock threshold",
  help: null,
  value: 5,
  is_secret: false,
  configured: true,
  is_public: false,
  mcp_access: "none" as const,
  sort_order: 1,
  updated_at: "2026-10-02T10:00:00.000Z",
};

const SECRET_SETTING = {
  ...SETTING,
  key: "inventory.api_token",
  label: "API token",
  value: null,
  is_secret: true,
  configured: true,
};

const GRANTS = {
  users: [{ id: "u1", display_name: "Sara" }],
  categories: [{ id: "c1", name: "Family" }],
};

function render(key = "inventory") {
  return ModuleSettingsPage({ params: Promise.resolve({ module: key }) });
}

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: { id: "u1", email: "root@example.com", displayName: "Root", role: "super_admin" },
  });
  loadModuleDetailMock.mockReset();
  loadModuleDetailMock.mockResolvedValue({ ok: true, module: MODULE });
  loadModuleSettingsMock.mockReset();
  loadModuleSettingsMock.mockResolvedValue({ ok: true, settings: [SETTING] });
  loadModuleGrantsMock.mockReset();
  loadModuleGrantsMock.mockResolvedValue({ ok: true, grants: GRANTS });
  loadModuleJobRunsMock.mockReset();
  loadModuleJobRunsMock.mockResolvedValue({ ok: true, runs: [] });
  loadModuleManifestMock.mockReset();
  loadModuleManifestMock.mockResolvedValue(null);
  loadAiConnectorsMock.mockReset();
  loadAiConnectorsMock.mockResolvedValue({ ok: true, connectors: [] });
  notFoundMock.mockClear();
});

describe("ModuleSettingsPage", () => {
  it("opts the segment out of the static shell", () => {
    expect(instant).toBe(false);
  });

  it("shows the breadcrumb, the heading, the state and the visibility badges", async () => {
    const html = renderToStaticMarkup(await render());

    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(html).toContain('href="/panel"');
    expect(html).toContain('href="/panel/inventory"');
    expect(html).toContain('href="/panel/inventory/settings"');
    expect(html).toContain('aria-label="Module pages"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("<h1");
    expect(html).toContain("Inventory");
    expect(html).toContain("Active");
    expect(html).toContain("Private");
    expect(loadModuleDetailMock).toHaveBeenCalledWith("inventory", "en");
    expect(loadModuleSettingsMock).toHaveBeenCalledWith("inventory");
    expect(loadModuleGrantsMock).toHaveBeenCalledWith("inventory");
  });

  it("marks a public module as public", async () => {
    loadModuleDetailMock.mockResolvedValue({ ok: true, module: { ...MODULE, is_public: true } });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("Public");
    expect(html).not.toContain("Private");
  });

  it("shows key, version, the full digest and the dates", async () => {
    const html = renderToStaticMarkup(await render());

    expect(html).toContain("Key");
    expect(html).toContain("inventory");
    expect(html).toContain("Version");
    expect(html).toContain("1.0.0");
    expect(html).toContain("Manifest digest");
    expect(html).toContain(`title="${MODULE.manifest_digest}"`);
    expect(html).toContain("Installed");
    expect(html).toContain("Updated");
  });

  it("shows the MCP section with the tools the manifest declares", async () => {
    loadModuleManifestMock.mockResolvedValue({
      mcp_tools: [
        { name: "inventory_list", kind: "read", description: "List", scopes: ["inventory:read"] },
        {
          name: "inventory_adjust",
          kind: "write",
          description: "Adjust",
          scopes: ["inventory:write"],
        },
      ],
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain('id="module-mcp-title"');
    expect(html).toContain("inventory_list");
    expect(html).toContain("inventory:read");
    expect(html).toContain("inventory_adjust");
    expect(html).toContain("inventory:write");
    // The same section reads out the administration plane and where to connect.
    expect(html).toContain("Administration over MCP");
    expect(html).toContain("/mcp/admin");
    // The stored exposure is the selected ceiling, not a read-only fact.
    expect(html).toMatch(/<option[^>]*value="read"[^>]*selected=""/);
  });

  it("says a module declares no MCP tools instead of showing an empty table", async () => {
    const html = renderToStaticMarkup(await render());

    expect(html).toContain("This module declares no user tools.");
    expect(html).toContain("This module declares no administration tools.");
  });

  it("places the MCP section after grants and before the actions", async () => {
    const html = renderToStaticMarkup(await render());

    const grants = html.indexOf('id="module-grants-title"');
    const mcp = html.indexOf('id="module-mcp-title"');
    const actions = html.indexOf('id="module-actions-title"');

    // MCP sits at the end of the settings flow, right before Update/Deactivate/
    // Uninstall, so a later reorder that pushes it back to the top fails here.
    expect(grants).toBeGreaterThan(-1);
    expect(mcp).toBeGreaterThan(grants);
    expect(actions).toBeGreaterThan(mcp);
  });

  it("reserves read_write for a superadmin in the MCP selector", async () => {
    const superAdmin = renderToStaticMarkup(await render());

    expect(superAdmin).not.toMatch(/<option[^>]*value="read_write"[^>]*disabled=""/);

    requirePanelMock.mockResolvedValue({
      user: { id: "a1", email: "admin@example.com", displayName: "Admin", role: "admin" },
    });

    const admin = renderToStaticMarkup(await render());

    expect(admin).toMatch(/<option[^>]*value="read_write"[^>]*disabled=""/);
    expect(admin).toContain("Only a superadmin can change MCP exposure.");
  });

  it("lists only the languages with a name and offers to add another", async () => {
    loadModuleDetailMock.mockResolvedValue({
      ok: true,
      module: { ...MODULE, public_names: { es: "Inventario" } },
    });

    const html = renderToStaticMarkup(await render());

    // One row for the language that has a name, not nine empty ones.
    expect(html.match(/id="module-public-name-[a-z]{2}"/g)).toHaveLength(1);
    expect(html).toContain('id="module-public-name-es"');
    expect(html).toContain('value="Inventario"');
    // The add form offers the languages still free and the factory name.
    expect(html).toContain('id="module-public-name-add-locale"');
    expect(html).toContain('id="module-public-name-add"');
    expect(html).toContain('placeholder="Inventory"');
    expect(html.match(/value="en"/g)).toHaveLength(1);
    expect(html).toContain("Delete");
  });

  it("shows the empty state when the module has no public names", async () => {
    loadModuleDetailMock.mockResolvedValue({
      ok: true,
      module: { ...MODULE, public_names: {} },
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("No public names yet.");
    expect(html.match(/id="module-public-name-[a-z]{2}"/g)).toBeNull();
  });

  it("treats a missing module as a real 404", async () => {
    loadModuleDetailMock.mockResolvedValue({ ok: false, code: "not_found" });

    await expect(render("missing")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalled();
    expect(loadModuleSettingsMock).not.toHaveBeenCalled();
  });

  it("renders the generic 403 without loading the module", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "u9", email: "user@example.com", displayName: "User", role: "admin" },
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("You do not have access to this page.");
    expect(loadModuleDetailMock).not.toHaveBeenCalled();
  });

  it("shows a load failure with the request id and a retry link", async () => {
    loadModuleDetailMock.mockResolvedValue({
      ok: false,
      code: "internal",
      requestId: "req-500",
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("load this module");
    expect(html).toContain("Something went wrong on the server.");
    expect(html).toContain("req-500");
    expect(html).toContain('href="/panel/inventory/settings"');
  });

  it("offers Deactivate while the module is active", async () => {
    const html = renderToStaticMarkup(await render());

    expect(html).toContain(">Deactivate<");
    expect(html).not.toContain(">Activate<");
  });

  it.each(["installed", "disabled"] as const)("offers Activate while the module is %s", async (state) => {
    loadModuleDetailMock.mockResolvedValue({ ok: true, module: { ...MODULE, state } });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain(">Activate<");
    expect(html).not.toContain(">Deactivate<");
  });

  it("stays reachable while the module is disabled and keeps the workspace tabs", async () => {
    loadModuleDetailMock.mockResolvedValue({ ok: true, module: { ...MODULE, state: "disabled" } });
    loadModuleManifestMock.mockResolvedValue({
      key: "inventory",
      version: "1.0.0",
      branding: { description: "Inventory", icon: "assets/icon.svg", color: "indigo" },
      admin_pages: [
        { route: "overview", label: "Overview", icon: "box", group: "module", role: "admin" },
        { route: "items", label: "Items", icon: "box", group: "module", role: "admin" },
      ],
      settings: [],
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain(">Activate<");
    expect(html).not.toContain("Open module");
    expect(html).toContain('aria-label="Module pages"');
    expect(html).toContain('href="/panel/inventory"');
    expect(html).toContain('href="/panel/inventory/items"');
    expect(html).toContain('href="/panel/inventory/settings"');
    expect(html).toContain('aria-current="page"');
  });

  it("offers Uninstall with its own confirmation to a super_admin only", async () => {
    const html = renderToStaticMarkup(await render());
    expect(html).toContain(">Uninstall<");
    expect(html).toContain("Uninstall Inventory?");
    expect(html).toContain(">Uninstall module<");

    requirePanelMock.mockResolvedValue({
      user: { id: "u2", email: "admin@example.com", displayName: "Admin", role: "admin" },
    });
    const adminHtml = renderToStaticMarkup(await render());

    expect(adminHtml).not.toContain(">Uninstall<");
    expect(adminHtml).not.toContain("Uninstall Inventory?");
  });

  it("links every grant to its member and its category", async () => {
    const html = renderToStaticMarkup(await render());

    expect(html).toContain("Grants");
    expect(html).toContain('href="/panel/members/u1"');
    expect(html).toContain("Sara");
    expect(html).toContain('href="/panel/categories/c1"');
    expect(html).toContain("Family");
  });

  it("explains an empty grant list instead of an empty box", async () => {
    loadModuleGrantsMock.mockResolvedValue({
      ok: true,
      grants: { users: [], categories: [] },
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("No access has been granted yet.");
    expect(html).not.toContain('href="/panel/members/u1"');
  });

  it("renders an editable form for each setting, secrets as write-only", async () => {
    loadModuleSettingsMock.mockResolvedValue({
      ok: true,
      settings: [SETTING, SECRET_SETTING],
    });
    loadModuleManifestMock.mockResolvedValue({
      key: "inventory",
      version: "1.0.0",
      branding: { description: "Inventory", icon: "assets/icon.svg", color: "indigo" },
      settings: [
        {
          category: "inventory",
          label: "Inventory",
          sort_order: 10,
          settings: [
            {
              key: "low_stock_threshold",
              type: "int",
              min: 1,
              max: 20,
              step: 1,
              control: "slider",
              default: 5,
              label: "Low stock threshold",
              is_public: false,
              is_secret: false,
              mcp_access: "read",
              sort_order: 10,
            },
            {
              key: "api_token",
              type: "string",
              label: "API token",
              is_public: false,
              is_secret: true,
              mcp_access: "none",
              sort_order: 20,
            },
          ],
        },
      ],
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("Low stock threshold");
    expect(html).toContain("API token");
    expect(html).toContain("name=\"value\"");
    // The int setting is a slider with its range from the manifest.
    expect(html).toContain('type="range"');
    expect(html).toContain('min="1"');
    expect(html).toContain('max="20"');
    // A secret is editable but never shows the stored value.
    expect(html).toContain('type="password"');
    expect(html).not.toContain("secret-value");
    expect(html).not.toContain("Open module");
  });

  it("passes a select setting's options to the form", async () => {
    loadModuleSettingsMock.mockResolvedValue({
      ok: true,
      settings: [
        {
          ...SETTING,
          key: "inventory.default_visibility",
          label: "Default visibility",
          help: "household or private.",
          value: "household",
        },
      ],
    });
    loadModuleManifestMock.mockResolvedValue({
      key: "inventory",
      version: "1.0.0",
      branding: { description: "Inventory", icon: "assets/icon.svg", color: "indigo" },
      settings: [
        {
          category: "inventory",
          label: "Inventory",
          sort_order: 10,
          settings: [
            {
              key: "default_visibility",
              type: "string",
              control: "select",
              options: [
                { value: "household", label: "Household" },
                { value: "private", label: "Private" },
              ],
              default: "household",
              label: "Default visibility",
              help: "household or private.",
              is_public: false,
              is_secret: false,
              mcp_access: "none",
              sort_order: 10,
            },
          ],
        },
      ],
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("<select");
    expect(html).toContain('value="household" selected=""');
    expect(html).toContain(">Household</option>");
    expect(html).toContain(">Private</option>");
  });

  it("offers an update when the package is newer or its manifest changed at the same version", async () => {
    loadModuleManifestMock.mockResolvedValue({
      key: "inventory",
      version: "2.0.0",
      branding: { description: "Inventory", icon: "assets/icon.svg", color: "indigo" },
      admin_pages: [],
      settings: [],
    });

    const html = renderToStaticMarkup(await render());
    expect(html).toContain("Update v2.0.0");

    const sameVersion = {
      key: "inventory",
      version: "1.0.0",
      branding: { description: "Inventory", icon: "assets/icon.svg", color: "indigo" },
      admin_pages: [],
      settings: [],
    };
    loadModuleManifestMock.mockResolvedValue(sameVersion);
    const changed = renderToStaticMarkup(await render());
    expect(changed).toContain("Update v1.0.0");

    loadModuleDetailMock.mockResolvedValue({
      ok: true,
      module: { ...MODULE, manifest_digest: sha256(JSON.stringify(sameVersion)) },
    });
    const same = renderToStaticMarkup(await render());
    expect(same).not.toContain("Update v");
  });

  it("offers the public switch and explains what it changes", async () => {
    const html = renderToStaticMarkup(await render());

    expect(html).toContain("Who can use it");
    expect(html).toContain("Every user (public module)");
    expect(html).toContain("without individual grants");
  });

  it("says the grants no longer decide access while the module is public", async () => {
    loadModuleDetailMock.mockResolvedValue({ ok: true, module: { ...MODULE, is_public: true } });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("these grants don&#x27;t change who can use it");
  });

  it("labels the app action key and screen instead of floating them", async () => {
    loadModuleManifestMock.mockResolvedValue({
      key: "inventory",
      version: "1.0.0",
      branding: { description: "Inventory", icon: "assets/icon.svg", color: "indigo" },
      admin_pages: [],
      settings: [],
      app_actions: [
        { key: "add_expense", label: "Add expense", icon: "plus", screen: "owe_expense" },
      ],
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("<th");
    expect(html).toContain("Action");
    expect(html).toContain("Key");
    expect(html).toContain("Screen");
    expect(html).toContain("Add expense");
    expect(html).toContain("add_expense");
    expect(html).toContain("owe_expense");
    expect(html).toContain("The app sends the key and opens the screen. Read-only.");
  });

  it("renders the Finanzas AI setting as a proper control on the standard module settings page", async () => {
    const finances = { ...MODULE, key: "finances", name: "Finances" };
    loadModuleDetailMock.mockResolvedValue({ ok: true, module: finances });
    loadModuleSettingsMock.mockResolvedValue({
      ok: true,
      settings: [
        {
          ...SETTING,
          key: "finances.ai",
          label: "AI connector and model",
          value: null,
          configured: true,
        },
      ],
    });
    loadModuleManifestMock.mockResolvedValue({
      key: "finances",
      version: "1.6.0",
      branding: { description: "Finances", icon: "assets/icon.svg", color: "graphite" },
      settings: [
        {
          category: "finances",
          label: "Finances",
          sort_order: 100,
          settings: [
            {
              key: "ai",
              type: "json",
              default: null,
              label: "AI connector and model",
              is_public: false,
              is_secret: false,
              mcp_access: "none",
              sort_order: 70,
            },
          ],
        },
      ],
      admin_pages: [],
    });
    loadAiConnectorsMock.mockResolvedValue({
      ok: true,
      connectors: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          name: "OpenCode Console",
          provider: "opencode_console",
          apiKeyLast4: "wxyz",
          keyStatus: "ok",
          status: "active",
          statusChangedAt: null,
          lastTestAt: null,
          lastTestOk: null,
          lastTestError: null,
          monthlyCapMicros: null,
          billingCurrency: "EUR",
          zeroRetentionConfirmedAt: null,
          zeroRetentionConfirmedBy: null,
          sortOrder: 0,
          archivedAt: null,
          createdBy: null,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
          referenced: false,
          referencedAsPrimary: false,
        },
      ],
    });

    const html = renderToStaticMarkup(await render("finances"));

    expect(loadAiConnectorsMock).toHaveBeenCalled();
    expect(html).toContain("AI connector and model");
    expect(html).toContain("Primary connector and model");
    expect(html).toContain('href="/panel/settings/ai"');
    expect(html).toContain("OpenCode Console");
  });

  it("shows the Finanzas statement reminder settings and scheduled job on the standard settings page", async () => {
    const finances = { ...MODULE, key: "finances", name: "Finances" };
    loadModuleDetailMock.mockResolvedValue({ ok: true, module: finances });
    loadModuleSettingsMock.mockResolvedValue({
      ok: true,
      settings: [
        {
          ...SETTING,
          key: "finances.statement_reminder_enabled",
          label: "Statement reminders",
          help: "Send the group owner a push notification when a bank account has no import covering the previous month. It can also be turned off for each bank account.",
          value: true,
        },
        {
          ...SETTING,
          key: "finances.statement_reminder_days",
          label: "Days after month end to remind",
          help: "Wait this many days after the end of the previous month before sending the missing-statement reminder (1 to 31, default 14).",
          value: 14,
        },
      ],
    });
    const reminderSettings = [
      {
        key: "statement_reminder_enabled",
        type: "bool",
        default: true,
        label: "Statement reminders",
        help: "Send the group owner a push notification when a bank account has no import covering the previous month. It can also be turned off for each bank account.",
        is_public: false,
        is_secret: false,
        mcp_access: "none",
        sort_order: 80,
      },
      {
        key: "statement_reminder_days",
        type: "int",
        min: 1,
        max: 31,
        default: 14,
        label: "Days after month end to remind",
        help: "Wait this many days after the end of the previous month before sending the missing-statement reminder (1 to 31, default 14).",
        is_public: false,
        is_secret: false,
        mcp_access: "none",
        sort_order: 90,
      },
    ];
    loadModuleManifestMock.mockResolvedValue({
      key: "finances",
      version: "1.11.0",
      branding: { description: "Finances", icon: "assets/icon.svg", color: "graphite" },
      settings: [{ category: "finances", label: "Finances", sort_order: 100, settings: reminderSettings }],
      jobs: [
        {
          key: "statement_reminders",
          schedule: "*/30 * * * *",
          fn: "job_statement_reminders",
          timeout_seconds: 30,
        },
      ],
      admin_pages: [],
    });

    const html = renderToStaticMarkup(await render("finances"));

    expect(html).toContain("Statement reminders");
    expect(html).toContain("Days after month end to remind");
    expect(html).toContain("finances.statement_reminder_enabled");
    expect(html).toContain("finances.statement_reminder_days");
    expect(html).toContain('type="number" min="1" max="31"');
    expect(html).toContain('name="value" value="14"');
    expect(html).toContain("statement_reminders");
    expect(html).toContain("*/30 * * * *");
  });

  it("explains an empty settings list", async () => {
    loadModuleSettingsMock.mockResolvedValue({ ok: true, settings: [] });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("This module has no settings.");
  });

  it("names the failing section when the settings cannot be loaded", async () => {
    loadModuleSettingsMock.mockResolvedValue({ ok: false, code: "internal", requestId: "req-set" });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("req-set");
    expect(html).toContain("load the module settings.");
  });

  it("hides the grants section when the grants cannot be loaded", async () => {
    loadModuleGrantsMock.mockResolvedValue({
      ok: false,
      code: "insufficient_scope",
      requestId: "req-grants",
    });

    const html = renderToStaticMarkup(await render());

    expect(html).toContain("req-grants");
    expect(html).not.toContain('href="/panel/members/u1"');
  });
});
