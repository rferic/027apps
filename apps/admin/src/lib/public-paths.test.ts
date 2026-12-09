import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
  it.each([
    "/",
    "/self-host",
    "/self-host/",
    "/robots.txt",
    "/sitemap.xml",
    "/cookies",
    "/cookies/",
    "/integrations/ai",
    "/integrations/ai/",
    "/help",
    "/help/firebase",
    "/help/firebase/",
    "/invite/027_inv_abc123",
    "/invite/027_inv_abc123/",
    "/migrate/027_mig_abc123",
    "/migrate/027_mig_abc123/",
    "/join/027_join_abc123",
    "/join/027_join_abc123/",
    "/forgot-password",
    "/auth/confirm",
    "/app/manifest.webmanifest",
    "/app/sw.js",
    "/app/offline",
    // The MCP client fetches this before it has any credential (RFC 9728).
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/",
    "/.well-known/oauth-protected-resource/mcp",
    "/.well-known/oauth-protected-resource/mcp/notnow",
  ])("allows %s", (pathname) => {
    expect(isPublicPath(pathname)).toBe(true);
  });

  it.each([
    "/setup",
    "/login",
    "/panel/members",
    "/helpful",
    "/help/other",
    "/help/firebase/secret",
    "/invite",
    "/invite/",
    "/invite/a/b",
    "/invites/x",
    "/invite/..",
    "/invite/../panel/members",
    "/migrate",
    "/migrate/",
    "/migrate/a/b",
    "/migrate/..",
    "/join",
    "/join/",
    "/join/a/b",
    "/join/..",
    // Only the OAuth metadata is public under the well-known tree.
    "/.well-known/assetlinks.json",
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resourcex",
  ])("does not expose %s", (pathname) => {
    expect(isPublicPath(pathname)).toBe(false);
  });
});
