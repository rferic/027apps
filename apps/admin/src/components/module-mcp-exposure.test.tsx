import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { ModuleMcpExposurePanel } from "./module-mcp-exposure";
import type { ModuleMcpExposure, ModuleMcpTool } from "@/lib/module-mcp";

const TOOLS: ModuleMcpTool[] = [
  {
    name: "expenses_list",
    kind: "read",
    scopes: ["expenses:read"],
    audience: "user",
    exposure: "default",
  },
  {
    name: "expenses_export",
    kind: "read",
    scopes: ["expenses:read"],
    audience: "user",
    exposure: "optional",
  },
  {
    name: "admin_reindex",
    kind: "write",
    scopes: ["modules:write"],
    audience: "admin",
    exposure: "optional",
  },
];

const BASE_PROPS = {
  moduleKey: "owe-no",
  exposure: "read" as ModuleMcpExposure,
  optionalEnabled: [] as string[],
  canWrite: true,
  tools: TOOLS,
  adminUrl: "https://family.example.com/mcp/admin",
};

function render(props: Partial<typeof BASE_PROPS> = {}): string {
  return renderToStaticMarkup(
    <ModuleMcpExposurePanel {...BASE_PROPS} {...props} messages={{}} />,
  );
}

/** The option React marked as selected, as the browser would show it. */
function selectedOption(html: string): string | undefined {
  return html.match(/<option([^>]*)selected=""([^>]*)>([^<]*)<\/option>/)?.[3];
}

/** The `<input>` of one tool switch, whatever attribute order React emitted. */
function toolSwitch(html: string, name: string): string | undefined {
  return html.match(new RegExp(`<input[^>]*id="module-mcp-tool-${name}"[^>]*>`))?.[0];
}

describe("ModuleMcpExposurePanel", () => {
  it("marks the stored exposure as the selected option", () => {
    expect(selectedOption(render({ exposure: "none" }))).toBe("None");
    expect(selectedOption(render({ exposure: "read" }))).toBe("Read");
    expect(selectedOption(render({ exposure: "read_write" }))).toBe("Read and write");
  });

  it("offers the three ceilings and disables read_write for an admin", () => {
    const html = render({ canWrite: false });

    expect(html).toContain('value="none"');
    expect(html).toContain('value="read"');
    expect(html).toMatch(/<option[^>]*value="read_write"[^>]*disabled=""/);
    expect(html).toContain("Only a superadmin can change MCP exposure.");
  });

  it("lets a superadmin choose read_write", () => {
    const html = render({ canWrite: true });

    expect(html).not.toMatch(/<option[^>]*value="read_write"[^>]*disabled=""/);
    expect(html).not.toContain("Only a superadmin can change MCP exposure.");
  });

  it("splits the tools into user and administration lists with their exposure", () => {
    const html = render();

    expect(html).toContain("User tools");
    expect(html).toContain("Administration tools");
    expect(html).toContain("expenses_list");
    expect(html).toContain("expenses_export");
    expect(html).toContain("admin_reindex");
    expect(html).toContain("expenses:read");
    expect(html).toContain("Optional");
    expect(html).toContain("modules:write");
  });

  it("always enables a default tool and switches optional ones from the stored list", () => {
    const html = render({ optionalEnabled: ["expenses_export"] });

    expect(toolSwitch(html, "expenses_list")).toBeUndefined();
    expect(html).toContain("Visible always");
    expect(toolSwitch(html, "expenses_export")).toContain('checked=""');
    expect(toolSwitch(html, "admin_reindex")).not.toContain('checked=""');
  });

  it("disables the switches for a session that may not change the exposure", () => {
    const html = render({ canWrite: false });

    expect(toolSwitch(html, "expenses_export")).toContain('disabled=""');
    expect(toolSwitch(html, "admin_reindex")).toContain('disabled=""');
  });

  it("says a list that is empty instead of leaving an empty table", () => {
    const userOnly = render({ tools: [TOOLS[0]!] });

    expect(userOnly).toContain("This module declares no administration tools.");
    expect(userOnly).not.toContain("This module declares no user tools.");

    const adminOnly = render({ tools: [TOOLS[2]!] });

    expect(adminOnly).toContain("This module declares no user tools.");
    expect(adminOnly).not.toContain("This module declares no administration tools.");

    expect(render({ tools: [] })).toContain("This module declares no user tools.");
  });

  it("explains that the ceiling is not what the switch decides", () => {
    const html = render();

    expect(html).toContain("Exposure ceiling");
    expect(html).toContain("what is visible by default");
    expect(html).toContain("still hides write tools");
  });

  it("says what each ceiling does, next to the selector", () => {
    const html = render();

    expect(html).toContain(
      "A ceiling of none exposes nothing; read allows only reading; read and write allows reading and writing.",
    );
  });

  it("draws the ceiling selector with the panel's own chevron, not the browser arrow", () => {
    const html = render();
    const select = html.match(/<select[^>]*id="module-mcp-exposure"[^>]*>/)?.[0];

    // The native arrow goes away and leaves room for the shared chevron.
    expect(select).toContain("appearance-none");
    expect(select).toContain("pr-8");
    // The chevron is decorative and vertically centred on the control.
    expect(html).toMatch(
      /<span aria-hidden="true" class="pointer-events-none absolute inset-y-0 right-3 flex items-center/,
    );
  });

  it("marks a tool the ceiling still hides", () => {
    const html = render({ exposure: "read", optionalEnabled: ["admin_reindex"] });

    expect(html).toContain("Hidden while the ceiling is read-only");
  });

  it("does not claim to be saving when idle", () => {
    expect(render()).not.toContain("Saving…");
  });

  it("reads out the administration plane and how to connect", () => {
    const html = render();

    expect(html).toContain("Administration over MCP");
    expect(html).toContain("https://family.example.com/mcp/admin");
    expect(html).toContain("Read");
    expect(html).toContain("Write");
    expect(html).toContain(
      "Instance and maintenance status, people, modules, invitations, seat requests and the settings marked readable.",
    );
    expect(html).toContain("Every call, reads included, is recorded in the instance&#x27;s audit trail.");
    expect(html).toContain('href="/panel/keys"');
  });

  it("omits the administration readout when the endpoint is unknown", () => {
    const html = renderToStaticMarkup(
      <ModuleMcpExposurePanel
        moduleKey="owe-no"
        exposure="read"
        canWrite
        tools={TOOLS}
        messages={{}}
      />,
    );

    expect(html).not.toContain("Administration over MCP");
  });
});
