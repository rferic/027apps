import { describe, expect, it } from "vitest";
import { requireSessionCaller } from "./session-caller";

describe("requireSessionCaller", () => {
  it("lets a session through", () => {
    expect(() =>
      requireSessionCaller({ kind: "session", userId: "u1", role: "admin" }),
    ).not.toThrow();
  });

  it("refuses service and delegated keys so a leaked key cannot restore", () => {
    expect(() =>
      requireSessionCaller({ kind: "service", keyId: "k1", roleCap: "admin", scopes: ["settings:write"] }),
    ).toThrowError(expect.objectContaining({ code: "insufficient_scope" }));
    expect(() =>
      requireSessionCaller({ kind: "delegated", userId: "u1", keyId: "k2", roleCap: "admin", scopes: [] }),
    ).toThrowError(expect.objectContaining({ code: "insufficient_scope" }));
    expect(() => requireSessionCaller({ kind: "anon" })).toThrowError(
      expect.objectContaining({ code: "insufficient_scope" }),
    );
  });
});
