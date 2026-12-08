import { describe, expect, it } from "vitest";
import { GET } from "./route";
import {
  SHELL_CACHE_VERSION,
  SHELL_PRECACHE_PATHS,
} from "@/lib/pwa/service-worker";

describe("GET /app/sw.js", () => {
  it("is served as JavaScript with the /app scope", () => {
    const response = GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/javascript; charset=utf-8");
    // No trailing slash: the worker must control the canonical `/app` page,
    // not only the `/app/` subtree.
    expect(response.headers.get("service-worker-allowed")).toBe("/app");
    expect(response.headers.get("cache-control")).toBe("no-cache");
  });

  it("ships the versioned cache and the shell list", async () => {
    const body = await GET().text();

    expect(body).toContain(JSON.stringify(SHELL_CACHE_VERSION));
    expect(body).toContain(JSON.stringify(SHELL_PRECACHE_PATHS));
    expect(body).not.toMatch(/const PRECACHE = .*\/api/);
    expect(body).not.toMatch(/const PRECACHE = .*\/panel/);
  });

  it("waits for the user before activating a new worker", async () => {
    const body = await GET().text();
    const install = body.slice(
      body.indexOf('addEventListener("install"'),
      body.indexOf('addEventListener("activate"'),
    );

    expect(install).not.toContain("skipWaiting");
    expect(body).toContain('event.data.type === "SKIP_WAITING"');
  });
});
