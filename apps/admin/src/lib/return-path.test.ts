import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./return-path";

describe("safeReturnPath", () => {
  it("keeps a same-origin path with its query", () => {
    expect(safeReturnPath("/oauth/consent?authorization_id=abc")).toBe(
      "/oauth/consent?authorization_id=abc",
    );
    expect(safeReturnPath("/panel/settings/mcp")).toBe("/panel/settings/mcp");
  });

  it("refuses origin escapes and non-paths", () => {
    for (const value of [
      null,
      "",
      "panel",
      "//evil.example/oauth",
      "/\\evil.example",
      "https://evil.example/oauth",
      "javascript:alert(1)",
      "/line\nbreak",
    ]) {
      expect(safeReturnPath(value)).toBeNull();
    }
  });
});
