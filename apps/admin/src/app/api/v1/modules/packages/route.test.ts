import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

const state = vi.hoisted(() => ({
  caller: { kind: "session", userId: "admin-1", role: "admin" } as unknown,
  packages: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/modules-route-deps", () => {
  const db = {
    async query(sql: string) {
      if (sql.includes("from public.module_registry")) {
        return {
          rows: [
            { key: "finances", version: "1.0.0", state: "active", manifest_digest: "sha256:old" },
          ],
        };
      }
      return { rows: [] };
    },
  };
  return {
    modulesRouteDeps: async () => ({
      door: {
        rateLimitStorage: { increment: async () => ({ count: 1 }) },
        logger: () => undefined,
      },
      auth: async () => state.caller as Caller,
      manifest: async () => null,
      packages: async () => state.packages,
      modules: { db },
    }),
  };
});

import { GET } from "./route";

/** The default package: what the server normally ships under `packages/`. */
const FINANCES_PACKAGE = {
  id: "finances",
  key: "finances",
  name: "Finances",
  version: "1.1.0",
  description: "Accounts and movements",
  valid: true,
  branding: { color: "emerald", icon: "assets/icon.svg" },
  digest: "sha256:111",
};

beforeEach(() => {
  state.caller = { kind: "session", userId: "admin-1", role: "admin" };
  state.packages = [FINANCES_PACKAGE];
});

describe("GET /api/v1/modules/packages", () => {
  it("lists the server packages crossed with the install state for an admin", async () => {
    const res = await GET(new Request("http://panel.internal/api/v1/modules/packages"));

    expect(res.status).toBe(200);
    const body = (await res.json()) as { packages: Record<string, unknown>[] };
    expect(body.packages).toEqual([
      {
        key: "finances",
        name: "Finances",
        version: "1.1.0",
        description: "Accounts and movements",
        branding: { color: "emerald", icon: "assets/icon.svg" },
        valid: true,
        reason: null,
        installed: true,
        state: "active",
        update_available: true,
      },
    ]);
  });

  it("answers an empty catalogue when the server has no packages", async () => {
    state.packages = [];

    const res = await GET(new Request("http://panel.internal/api/v1/modules/packages"));

    expect(res.status).toBe(200);
    const body = (await res.json()) as { packages: unknown[] };
    expect(body.packages).toEqual([]);
  });

  it("answers 403 for a session that is not an administrator", async () => {
    state.caller = { kind: "session", userId: "user-1", role: "user" };

    const res = await GET(new Request("http://panel.internal/api/v1/modules/packages"));

    expect(res.status).toBe(403);
  });

  it("is a static segment next to the dynamic [key] route, so Next resolves it first", () => {
    const modules = join(process.cwd(), "src/app/api/v1/modules");

    expect(existsSync(join(modules, "packages/route.ts"))).toBe(true);
    expect(existsSync(join(modules, "[key]/route.ts"))).toBe(true);
  });
});
