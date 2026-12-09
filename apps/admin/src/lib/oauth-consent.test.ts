import { describe, expect, it } from "vitest";
import {
  describeConsentScopes,
  isHttpUrl,
  parseAuthorizationId,
  presentedModuleScopes,
  redirectHost,
  type ConsentModule,
} from "./oauth-consent";

const modules: ConsentModule[] = [
  { key: "todo", name: "NotNow", description: "Shared task lists." },
  { key: "owe-no", name: "OweNo", description: "Shared expenses." },
];

describe("parseAuthorizationId", () => {
  it("accepts the opaque ticket GoTrue redirects with", () => {
    expect(parseAuthorizationId("uebkycmori5udc66lmyam7yfnltzsodm")).toBe(
      "uebkycmori5udc66lmyam7yfnltzsodm",
    );
    expect(parseAuthorizationId("  abcDEF0123456789_-  ")).toBe("abcDEF0123456789_-");
  });

  it("rejects anything that is not a ticket", () => {
    for (const value of [null, undefined, 42, "", "short", "../etc/passwd", "abc def abc def abc"]) {
      expect(parseAuthorizationId(value)).toBeNull();
    }
  });
});

describe("isHttpUrl", () => {
  it("accepts http and https only", () => {
    expect(isHttpUrl("http://127.0.0.1:3999/callback")).toBe(true);
    expect(isHttpUrl("https://client.example/cb?code=1")).toBe(true);
    for (const value of ["javascript:alert(1)", "data:text/html,x", "/relative", "ftp://x", "", 1]) {
      expect(isHttpUrl(value)).toBe(false);
    }
  });
});

describe("redirectHost", () => {
  it("names the host the browser will visit", () => {
    expect(redirectHost("https://client.example:8443/callback?code=1")).toBe("client.example:8443");
    expect(redirectHost("not a url")).toBeNull();
  });
});

describe("presentedModuleScopes", () => {
  it("offers read for every module and read_write only up to the ceiling", () => {
    expect(
      presentedModuleScopes([
        { key: "todo", max: "read_write" },
        { key: "owe-no", max: "read" },
      ]),
    ).toEqual(new Set(["todo:read", "todo:read_write", "owe-no:read"]));
  });

  it("offers nothing when no module is grantable", () => {
    expect(presentedModuleScopes([])).toEqual(new Set());
  });
});

describe("describeConsentScopes", () => {
  it("groups the standard scopes the authorization server always asks for", () => {
    const result = describeConsentScopes("openid email profile", modules);

    expect(result.moduleScopes).toBe(0);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]!.id).toBe("sign-in");
    expect(result.groups[0]!.scopes.map((scope) => scope.scope)).toEqual([
      "openid",
      "email",
      "profile",
    ]);
  });

  it("groups module scopes by module and distinguishes read from read_write", () => {
    const result = describeConsentScopes("todo:read owe-no:read_write email", modules);

    expect(result.moduleScopes).toBe(2);
    const todo = result.groups.find((group) => group.id === "todo");
    const oweNo = result.groups.find((group) => group.id === "owe-no");
    expect(todo?.module?.name).toBe("NotNow");
    expect(todo?.scopes).toEqual([
      { type: "module", scope: "todo:read", module: modules[0], access: "read" },
    ]);
    expect(oweNo?.scopes).toEqual([
      { type: "module", scope: "owe-no:read_write", module: modules[1], access: "read_write" },
    ]);
  });

  it("keeps an unknown scope visible instead of hiding it", () => {
    const result = describeConsentScopes("tasks:read email", modules);

    expect(result.groups.find((group) => group.id === "other")?.scopes).toEqual([
      { type: "unknown", scope: "tasks:read" },
    ]);
    // `tasks` is a manifest scope, not a module key: it never opens a module group.
    expect(result.moduleScopes).toBe(0);
  });

  it("deduplicates and ignores extra whitespace in the request", () => {
    const result = describeConsentScopes("  email   email  todo:read todo:read ", modules);

    expect(result.groups.flatMap((group) => group.scopes).map((scope) => scope.scope)).toEqual([
      "email",
      "todo:read",
    ]);
  });

  it("answers no groups for an empty scope string", () => {
    expect(describeConsentScopes("", modules)).toEqual({ groups: [], moduleScopes: 0 });
  });
});
