import { describe, expect, it } from "vitest";
import {
  canChooseMcpExposure,
  mcpExposureFailureMessage,
  mcpExposureOptions,
  readMcpTools,
} from "./module-mcp";

describe("readMcpTools", () => {
  it("keeps name, kind and scopes of every declared tool", () => {
    const tools = readMcpTools([
      { name: "expenses_list", kind: "read", description: "List", scopes: ["expenses:read"] },
      {
        name: "expenses_create",
        kind: "write",
        description: "Create",
        scopes: ["expenses:write", "expenses:read"],
      },
    ]);

    expect(tools).toEqual([
      { name: "expenses_list", kind: "read", scopes: ["expenses:read"] },
      { name: "expenses_create", kind: "write", scopes: ["expenses:write", "expenses:read"] },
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
      { name: "expenses_list", kind: "read", scopes: ["expenses:read"] },
    ]);
  });

  it("returns no tools for a manifest that declares none or a shape that is not a list", () => {
    expect(readMcpTools([])).toEqual([]);
    expect(readMcpTools(undefined)).toEqual([]);
    expect(readMcpTools({ name: "expenses_list" })).toEqual([]);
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
      "Only a superadmin can expose read and write access.",
    );
    expect(mcpExposureFailureMessage({ ok: false, code: "conflict" })).toBe(
      "We couldn't save that change.",
    );
    expect(mcpExposureFailureMessage({ ok: false })).toBe("We couldn't save that change.");
  });
});
