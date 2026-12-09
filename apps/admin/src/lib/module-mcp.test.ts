import { describe, expect, it } from "vitest";
import {
  canChooseMcpExposure,
  combineMcpTools,
  mcpExposureFailureMessage,
  mcpExposureOptions,
  readMcpTools,
  type ModuleMcpTool,
} from "./module-mcp";

const DECLARED = [
  {
    name: "expenses_list",
    kind: "read",
    description: "List",
    scopes: ["expenses:read"],
  },
  {
    name: "expenses_create",
    kind: "write",
    description: "Create",
    scopes: ["expenses:write", "expenses:read"],
    audience: "admin",
    exposure: "optional",
  },
] as const;

describe("readMcpTools", () => {
  it("keeps the manifest fields and fills the schema defaults", () => {
    const tools = readMcpTools([...DECLARED]);

    expect(tools).toEqual([
      {
        name: "expenses_list",
        kind: "read",
        scopes: ["expenses:read"],
        audience: "user",
        exposure: "default",
      },
      {
        name: "expenses_create",
        kind: "write",
        scopes: ["expenses:write", "expenses:read"],
        audience: "admin",
        exposure: "optional",
      },
    ]);
  });

  it("drops a tool the panel cannot render instead of inventing fields", () => {
    const tools = readMcpTools([
      { name: "", kind: "read", scopes: ["expenses:read"] },
      { name: "no_kind", scopes: ["expenses:read"] },
      { name: "bad_kind", kind: "admin", scopes: ["expenses:read"] },
      { name: "no_scopes", kind: "read", scopes: [] },
      { name: "blank_scope", kind: "read", scopes: ["  "] },
      "not an object",
      { name: "expenses_list", kind: "read", scopes: ["expenses:read"] },
    ]);

    expect(tools).toEqual([
      {
        name: "expenses_list",
        kind: "read",
        scopes: ["expenses:read"],
        audience: "user",
        exposure: "default",
      },
    ]);
  });

  it("returns no tools for a manifest that declares none or a shape that is not a list", () => {
    expect(readMcpTools([])).toEqual([]);
    expect(readMcpTools(undefined)).toEqual([]);
    expect(readMcpTools({ name: "expenses_list" })).toEqual([]);
  });
});

describe("combineMcpTools", () => {
  const tools: ModuleMcpTool[] = [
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
      name: "expenses_email",
      kind: "write",
      scopes: ["expenses:write"],
      audience: "user",
      exposure: "optional",
    },
    {
      name: "admin_reindex",
      kind: "write",
      scopes: ["modules:write"],
      audience: "admin",
      exposure: "default",
    },
  ];

  it("splits the tools by audience and keeps the manifest order", () => {
    const groups = combineMcpTools(tools, [], "read_write");

    expect(groups.user.map((tool) => tool.name)).toEqual([
      "expenses_list",
      "expenses_export",
      "expenses_email",
    ]);
    expect(groups.admin.map((tool) => tool.name)).toEqual(["admin_reindex"]);
  });

  it("keeps default tools enabled and optional tools off until the instance switches them on", () => {
    const groups = combineMcpTools(tools, ["expenses_export"], "read_write");

    expect(groups.user.map((tool) => [tool.name, tool.enabled, tool.exposed])).toEqual([
      ["expenses_list", true, true],
      ["expenses_export", true, true],
      ["expenses_email", false, false],
    ]);
  });

  it("hides write tools when the ceiling is read, even when the instance enabled them", () => {
    const groups = combineMcpTools(tools, ["expenses_email"], "read");

    expect(groups.user.find((tool) => tool.name === "expenses_email")).toMatchObject({
      enabled: true,
      exposed: false,
    });
    expect(groups.admin[0]).toMatchObject({ enabled: true, exposed: false });
  });

  it("hides every tool when the ceiling is none", () => {
    const groups = combineMcpTools(tools, ["expenses_export", "expenses_email"], "none");

    expect(groups.user.every((tool) => !tool.exposed)).toBe(true);
    expect(groups.admin.every((tool) => !tool.exposed)).toBe(true);
  });
});

describe("MCP exposure ceiling", () => {
  it("offers none, read and read_write in that order", () => {
    expect(mcpExposureOptions()).toEqual(["none", "read", "read_write"]);
  });

  it("reserves read_write for a session that may write", () => {
    expect(canChooseMcpExposure("none", false)).toBe(true);
    expect(canChooseMcpExposure("read", false)).toBe(true);
    expect(canChooseMcpExposure("read_write", false)).toBe(false);
    expect(canChooseMcpExposure("read_write", true)).toBe(true);
  });

  it("explains a role refusal instead of hiding it behind the generic failure", () => {
    expect(mcpExposureFailureMessage({ ok: false, code: "insufficient_scope" })).toBe(
      "Only a superadmin can change MCP exposure.",
    );
    expect(mcpExposureFailureMessage({ ok: false, code: "conflict" })).toBe(
      "We couldn't save that change.",
    );
    expect(mcpExposureFailureMessage({ ok: false })).toBe("We couldn't save that change.");
  });
});
