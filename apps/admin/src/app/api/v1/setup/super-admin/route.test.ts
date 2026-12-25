import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  profiles: [] as Record<string, unknown>[],
  adminClientCalled: false,
}));

vi.mock("@/lib/api/door", async () => {
  const { withDoor } = await vi.importActual<typeof import("@027apps/core/api/door.js")>(
    "@027apps/core/api/door.js",
  );
  return {
    withDoor,
    getInfra: async () => ({
      deps: {
        rateLimitStorage: { increment: async () => ({ count: 1 }) },
        logger: () => undefined,
      },
      settingsDeps: {
        db: {
          query: async (sql: string) => ({
            rows: sql.includes("from public.profiles") ? state.profiles : [],
          }),
        },
        encryption: null,
        currencies: { isEnabled: async () => true },
      },
    }),
    withTransactionClient: async (fn: (db: unknown) => Promise<unknown>) =>
      fn({ query: async () => ({ rows: [] }) }),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => {
    state.adminClientCalled = true;
    throw new Error("admin client constructed");
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { signInWithPassword: async () => ({ data: {}, error: null }) },
  }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ set: vi.fn() }),
}));

import { POST } from "./route";

const VALID_BODY = {
  email: "admin@example.com",
  password: "a-long-password",
  display_name: "Admin",
};

function post(token?: string): Promise<Response> {
  return POST(
    new Request("http://localhost/api/v1/setup/super-admin", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token === undefined ? {} : { "x-setup-token": token }),
      },
      body: JSON.stringify(VALID_BODY),
    }),
  );
}

beforeEach(() => {
  state.profiles = [];
  state.adminClientCalled = false;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/v1/setup/super-admin bootstrap guard", () => {
  it("answers already_setup uniformly once an active super_admin exists", async () => {
    state.profiles = [{ id: "admin-1" }];

    const res = await post("any-token");

    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ error: { code: "already_setup" } });
    expect(state.adminClientCalled).toBe(false);
  });

  it("requires the configured bootstrap token before constructing Auth clients", async () => {
    vi.stubEnv("SETUP_BOOTSTRAP_TOKEN", "open-sesame");

    const res = await post();

    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      error: { code: string; details?: { fieldErrors?: { setup_token?: string[] } } };
    };
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.details?.fieldErrors?.setup_token).toBeDefined();
    expect(state.adminClientCalled).toBe(false);
  });

  it("rejects a wrong bootstrap token without revealing the expected value", async () => {
    vi.stubEnv("SETUP_BOOTSTRAP_TOKEN", "open-sesame");

    const res = await post("wrong-token");

    expect(res.status).toBe(400);
    const serialized = JSON.stringify(await res.json());
    expect(serialized).toContain("setup_token");
    expect(serialized).not.toContain("open-sesame");
    expect(state.adminClientCalled).toBe(false);
  });

  it("lets a matching bootstrap token proceed to the setup flow", async () => {
    vi.stubEnv("SETUP_BOOTSTRAP_TOKEN", "open-sesame");

    const res = await post("open-sesame");

    expect(res.status).toBe(500);
    expect(state.adminClientCalled).toBe(true);
  });

  it("keeps the open first-run flow when no bootstrap token is configured", async () => {
    const res = await post();

    expect(res.status).toBe(500);
    expect(state.adminClientCalled).toBe(true);
  });
});
