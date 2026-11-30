import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";

const state = vi.hoisted(() => ({
  caller: { kind: "session", userId: "admin-1", role: "admin" } as unknown,
}));

vi.mock("@/lib/modules-route-deps", () => {
  const db = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("public.profiles")) return { rows: [{ locale: "en" }] };
      if (sql.startsWith("select key from public.module_registry")) {
        return { rows: [{ key: "a" }, { key: "b" }] };
      }
      if (sql.includes("update public.module_registry")) {
        return {
          rows: (params[0] as string[]).map((key) => ({
            key,
            name: key,
            version: "1.0.0",
            state: "active",
            is_public: true,
            mcp_exposed: "read",
            manifest_digest: "sha256:abc",
            installed_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
            app_actions: [],
            demo: null,
          })),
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
      modules: { db, withTransaction: async (fn: (client: typeof db) => Promise<unknown>) => fn(db) },
    }),
  };
});

import { PATCH } from "./route";

function patch(body: unknown): Request {
  return new Request("http://panel.internal/api/v1/modules/order", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.caller = { kind: "session", userId: "admin-1", role: "admin" };
});

describe("PATCH /api/v1/modules/order", () => {
  it("rewrites the order in process and returns the modules reordered", async () => {
    const res = await PATCH(patch({ keys: ["b", "a"] }));

    expect(res.status).toBe(200);
    const body = (await res.json()) as { modules: { key: string }[] };
    expect(body.modules.map((module) => module.key)).toEqual(["b", "a"]);
  });

  it("answers 403 for a session that is not an administrator", async () => {
    state.caller = { kind: "session", userId: "user-1", role: "user" };

    const res = await PATCH(patch({ keys: ["a", "b"] }));

    expect(res.status).toBe(403);
  });

  it("answers 400 for a list with duplicates", async () => {
    const res = await PATCH(patch({ keys: ["a", "a"] }));

    expect(res.status).toBe(400);
  });

  it("is a static segment next to the dynamic [key] route, so Next resolves it first", () => {
    const modules = join(process.cwd(), "src/app/api/v1/modules");

    expect(existsSync(join(modules, "order/route.ts"))).toBe(true);
    expect(existsSync(join(modules, "[key]/route.ts"))).toBe(true);
  });
});
