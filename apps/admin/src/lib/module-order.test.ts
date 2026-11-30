import { beforeEach, describe, expect, it, vi } from "vitest";

const DEPS = { door: {}, auth: {}, modules: {} };
const modulesRouteMock = vi.fn();
const reorderRouteMock = vi.fn();
const getSessionMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("@/lib/modules-route-deps", () => ({
  modulesRouteDeps: async () => DEPS,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getSession: () => getSessionMock() },
  }),
}));

vi.mock("@027apps/core/modules/api.js", () => ({
  modulesRoute: (deps: unknown) => {
    void deps;
    return modulesRouteMock;
  },
  reorderModulesRoute: (deps: unknown) => {
    void deps;
    return reorderRouteMock;
  },
}));

import { moveModule } from "./module-order";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function catalogue(keys: string[]): Response {
  return json({ modules: keys.map((key) => ({ key })), total: keys.length, limit: 100, offset: 0 });
}

beforeEach(() => {
  modulesRouteMock.mockReset();
  reorderRouteMock.mockReset();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: { access_token: "token-123" } } });
  redirectMock.mockClear();
});

describe("moveModule", () => {
  it("swaps the module with the one above and PATCHes the whole list in process", async () => {
    modulesRouteMock.mockImplementation(async () => catalogue(["a", "b", "c"]));
    reorderRouteMock.mockResolvedValue(json({ modules: [{ key: "b" }, { key: "a" }, { key: "c" }] }));

    await expect(moveModule("b", "up")).resolves.toEqual({ ok: true });

    const read = modulesRouteMock.mock.calls[0]?.[0] as Request;
    expect(read.url).toBe("http://panel.internal/api/v1/modules?limit=100&offset=0&state=all");
    expect(read.headers.get("authorization")).toBe("Bearer token-123");

    const patch = reorderRouteMock.mock.calls[0]?.[0] as Request;
    expect(patch.method).toBe("PATCH");
    expect(patch.url).toBe("http://panel.internal/api/v1/modules/order");
    expect(patch.headers.get("authorization")).toBe("Bearer token-123");
    expect(patch.headers.get("content-type")).toBe("application/json");
    await expect(patch.json()).resolves.toEqual({ keys: ["b", "a", "c"] });
  });

  it("moves down the same way", async () => {
    modulesRouteMock.mockImplementation(async () => catalogue(["a", "b", "c"]));
    reorderRouteMock.mockResolvedValue(json({ modules: [] }));

    await expect(moveModule("b", "down")).resolves.toEqual({ ok: true });

    await expect(
      (reorderRouteMock.mock.calls[0]?.[0] as Request).json(),
    ).resolves.toEqual({ keys: ["a", "c", "b"] });
  });

  it("does not write when the module is already at that end", async () => {
    modulesRouteMock.mockImplementation(async () => catalogue(["a", "b"]));

    await expect(moveModule("a", "up")).resolves.toEqual({ ok: true });
    await expect(moveModule("b", "down")).resolves.toEqual({ ok: true });

    expect(reorderRouteMock).not.toHaveBeenCalled();
  });

  it("reports a module that is not in the catalogue", async () => {
    modulesRouteMock.mockImplementation(async () => catalogue(["a", "b"]));

    await expect(moveModule("ghost", "up")).resolves.toEqual({ ok: false, reason: "invalid_list" });
    expect(reorderRouteMock).not.toHaveBeenCalled();
  });

  it("maps a failed catalogue read to a failure state with its request id", async () => {
    modulesRouteMock.mockResolvedValue(
      json({ error: { code: "internal", request_id: "req-500" } }, 500, { "x-request-id": "req-500" }),
    );

    await expect(moveModule("a", "down")).resolves.toEqual({
      ok: false,
      reason: "failed",
      requestId: "req-500",
    });
    expect(reorderRouteMock).not.toHaveBeenCalled();
  });

  it("maps a 403 and a 400 from the reorder route", async () => {
    modulesRouteMock.mockImplementation(async () => catalogue(["a", "b"]));
    reorderRouteMock.mockResolvedValueOnce(json({ error: { code: "insufficient_scope" } }, 403));

    await expect(moveModule("a", "down")).resolves.toEqual({ ok: false, reason: "forbidden" });

    reorderRouteMock.mockResolvedValueOnce(json({ error: { code: "validation_failed" } }, 400));

    await expect(moveModule("a", "down")).resolves.toEqual({ ok: false, reason: "invalid_list" });
  });

  it("redirects to the login page when there is no session", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });

    await expect(moveModule("a", "down")).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(modulesRouteMock).not.toHaveBeenCalled();
  });
});
