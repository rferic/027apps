import { describe, expect, it } from "vitest";
import {
  isShellCacheable,
  SHELL_CACHE_PREFIX,
  SHELL_CACHE_VERSION,
  SHELL_PRECACHE_PATHS,
  shellCacheName,
} from "./service-worker";

describe("shell cache", () => {
  it("is versioned", () => {
    expect(shellCacheName()).toBe(`${SHELL_CACHE_PREFIX}${SHELL_CACHE_VERSION}`);
    expect(shellCacheName("v9")).not.toBe(shellCacheName());
  });

  it("precaches only the shell and its offline fallback", () => {
    expect(SHELL_PRECACHE_PATHS).toContain("/app");
    expect(SHELL_PRECACHE_PATHS).toContain("/app/offline");
    expect(SHELL_PRECACHE_PATHS).not.toContain("/");
    for (const path of SHELL_PRECACHE_PATHS) {
      expect(path.startsWith("/api")).toBe(false);
      expect(path.startsWith("/panel")).toBe(false);
      expect(path.startsWith("/invite")).toBe(false);
    }
  });
});

describe("isShellCacheable", () => {
  it.each([
    "/app",
    "/app/",
    "/app/settings",
    "/app/offline",
    "/_next/static/chunks/main.js",
    "/_next/static/css/app.css",
    "/icons/icon-192.png",
    "/brand/mark.svg",
  ])("caches the shell at %s", (pathname) => {
    expect(isShellCacheable(pathname)).toBe(true);
  });

  it.each([
    "/",
    "/api",
    "/api/v1/me",
    "/panel",
    "/panel/members",
    "/invite",
    "/invite/027_inv_abc",
    "/application",
    "/app-panel",
    "/app/api/stream",
    "/app/api/stream?screen=owe-no",
    "/self-host",
    "/login",
  ])("never caches %s", (pathname) => {
    expect(isShellCacheable(pathname)).toBe(false);
  });
});
