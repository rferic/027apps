import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { ModuleMcpExposurePanel } from "./module-mcp-exposure";
import type { ModuleMcpExposure, ModuleMcpTool } from "@/lib/module-mcp";

const TOOLS: ModuleMcpTool[] = [
  { name: "expenses_list", kind: "read", scopes: ["expenses:read"] },
  { name: "expenses_create", kind: "write", scopes: ["expenses:write"] },
];

function render(props?: {
  exposure?: ModuleMcpExposure;
  canWrite?: boolean;
  tools?: ModuleMcpTool[];
}): string {
  return renderToStaticMarkup(
    <ModuleMcpExposurePanel
      moduleKey="owe-no"
      exposure={props?.exposure ?? "read"}
      canWrite={props?.canWrite ?? true}
      tools={props?.tools ?? TOOLS}
      messages={{}}
    />,
  );
}

/** The option React marked as selected, as the browser would show it. */
function selectedOption(html: string): string | undefined {
  return html.match(/<option([^>]*)selected=""([^>]*)>([^<]*)<\/option>/)?.[3];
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
    expect(html).toContain("Only a superadmin can expose read and write access.");
  });

  it("lets a superadmin choose read_write", () => {
    const html = render({ canWrite: true });

    expect(html).not.toMatch(/<option[^>]*value="read_write"[^>]*disabled=""/);
    expect(html).not.toContain("Only a superadmin can expose read and write access.");
  });

  it("lists every declared tool with its kind and scopes", () => {
    const html = render();

    expect(html).toContain("expenses_list");
    expect(html).toContain("expenses:read");
    expect(html).toContain("expenses_create");
    expect(html).toContain("Write");
    expect(html).toContain("expenses:write");
  });

  it("says a module without tools declares none instead of showing an empty table", () => {
    const html = render({ tools: [] });

    expect(html).toContain("This module declares no MCP tools.");
    expect(html).not.toContain("<table");
  });

  it("explains that the ceiling is not the tool list", () => {
    const html = render();

    expect(html).toContain("Exposure ceiling");
    expect(html).toContain("still decide what is available");
  });

  it("does not claim to be saving when idle", () => {
    expect(render()).not.toContain("Saving…");
  });
});
