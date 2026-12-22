import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const infra = vi.hoisted(() => ({
  caller: { kind: "session", userId: "user-1", role: "user" } as unknown,
  scopes: ["dates:read"] as string[] | null,
  rows: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: {
      db: { query: async () => ({ rows: infra.rows }) },
      encryption: null,
    },
  }),
  runInTransaction: (fn: (db: unknown) => Promise<unknown>) => fn({}),
}));
vi.mock("@027apps/dates/google/store-postgres.js", () => ({
  createPostgresGoogleStore: () => ({}),
}));
vi.mock("@027apps/dates/google/connection.js", () => ({
  getGoogleConnectionView: async () => null,
}));

import { GET } from "./route";

const ORIGINAL_ENV = {
  id: process.env.GOOGLE_CLIENT_ID,
  secret: process.env.GOOGLE_CLIENT_SECRET,
};

function restoreEnv(): void {
  if (ORIGINAL_ENV.id === undefined) delete process.env.GOOGLE_CLIENT_ID;
  else process.env.GOOGLE_CLIENT_ID = ORIGINAL_ENV.id;
  if (ORIGINAL_ENV.secret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
  else process.env.GOOGLE_CLIENT_SECRET = ORIGINAL_ENV.secret;
}

function statusRequest(): Request {
  return new Request("https://family.example.com/api/v1/dates/google/status");
}

beforeEach(() => {
  infra.scopes = ["dates:read"];
  infra.rows = [];
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
});

afterEach(() => {
  restoreEnv();
});

afterAll(() => {
  restoreEnv();
});

describe("GET /api/v1/dates/google/status with real config resolution", () => {
  it("reports configured true from env alone and never returns the client credentials", async () => {
    process.env.GOOGLE_CLIENT_ID = "env-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "env-client-secret";

    const response = await GET(statusRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      configured: true,
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      connection: null,
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("env-client-id");
    expect(serialized).not.toContain("env-client-secret");
  });

  it("reports configured false for a partial env pair without leaking the value", async () => {
    process.env.GOOGLE_CLIENT_ID = "env-client-id";

    const response = await GET(statusRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      configured: false,
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      connection: null,
    });
    expect(JSON.stringify(body)).not.toContain("env-client-id");
  });

  it("reports configured false when env and stored settings are both absent", async () => {
    const response = await GET(statusRequest());
    await expect(response.json()).resolves.toEqual({
      configured: false,
      redirectUri: "https://family.example.com/api/v1/dates/google/callback",
      connection: null,
    });
  });
});
