import { describe, expect, it } from "vitest";
import type { Caller, DoorDeps, LogEntry } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import { createInMemoryAdminActionStore } from "../api/admin-actions";
import { createSettingsEncryption } from "../crypto";
import { createInMemoryProviderStore } from "./store.js";
import type { ProviderAdapter, ProviderReadOutcome } from "./adapter.js";
import {
  clearProviderTokenRoute,
  providerStatusRoute,
  saveProviderTokenRoute,
  type ProviderRouteDeps,
} from "./api.js";

const TOKEN = "vercel_readonly_token_abcdef1234";
const MASTER = Buffer.alloc(32, 5).toString("base64");
const NOW = new Date("2026-12-26T10:00:00.000Z");

const SUPER: Caller = { kind: "session", userId: "root-1", role: "super_admin" };
const ADMIN: Caller = { kind: "session", userId: "admin-1", role: "admin" };
const USER: Caller = { kind: "session", userId: "user-1", role: "user" };

const OK: ProviderReadOutcome = {
  state: "ok",
  currency: "USD",
  charges: [{ date: "2026-12-25", amountMicros: 1_250_000 }],
  metrics: [{ key: "function_invocations", value: 3, unit: "count" }],
  errorCode: null,
};

function counting(): RateLimitStorage {
  const counts = new Map<string, number>();
  return {
    async increment(key) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { count };
    },
  };
}

function harness(caller: Caller = SUPER, options: { key?: string | null; adapter?: ProviderAdapter } = {}) {
  const store = createInMemoryProviderStore();
  const actions = createInMemoryAdminActionStore();
  const logs: LogEntry[] = [];
  const calls = { verify: 0, read: 0 };
  const adapter: ProviderAdapter = options.adapter ?? {
    id: "vercel",
    async verify() {
      calls.verify += 1;
      return { ok: true };
    },
    async read() {
      calls.read += 1;
      return OK;
    },
  };
  const door: DoorDeps = {
    rateLimitStorage: counting(),
    logger: (entry) => logs.push(entry),
  };
  const deps: ProviderRouteDeps = {
    door,
    auth: async () => caller,
    provider: {
      store,
      encryption:
        options.key === null ? null : createSettingsEncryption(options.key ?? MASTER),
      adapter,
      now: () => NOW,
    },
    actions,
  };
  return { deps, store, actions, logs, calls };
}

function request(method: string, path: string, payload?: unknown): Request {
  const url = `http://local/api/v1/settings/provider${path}`;
  return new Request(url, {
    method,
    headers: payload === undefined ? {} : { "content-type": "application/json" },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
}

async function save(deps: ProviderRouteDeps, token = TOKEN) {
  return saveProviderTokenRoute(deps)(request("PUT", "/credentials", { token }));
}

describe("GET /settings/provider", () => {
  it("returns the unconfigured state to a super_admin without calling the provider", async () => {
    const { deps, calls } = harness();

    const response = await providerStatusRoute(deps)(request("GET", ""));
    const json = (await response.json()) as { provider: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(json.provider).toMatchObject({
      provider: "vercel",
      state: "unconfigured",
      writable: true,
      credentials: null,
      charges: [],
    });
    expect(calls.read).toBe(0);
    expect(calls.verify).toBe(0);
  });

  it("serves the cached read on a second visit and never includes the token", async () => {
    const { deps, calls } = harness();
    await save(deps);

    const first = await providerStatusRoute(deps)(request("GET", ""));
    const second = await providerStatusRoute(deps)(request("GET", ""));
    const firstBody = await first.text();
    const secondBody = await second.text();

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(calls.read).toBe(1);
    expect(firstBody).not.toContain(TOKEN);
    expect(secondBody).not.toContain(TOKEN);
    expect(JSON.parse(secondBody)).toMatchObject({
      provider: { state: "ok", readAt: NOW.toISOString() },
    });
  });

  it("refuses admin, user and anonymous callers with no audit row", async () => {
    for (const caller of [ADMIN, USER]) {
      const { deps, actions, calls } = harness(caller);
      const response = await providerStatusRoute(deps)(request("GET", ""));
      expect(response.status).toBe(403);
      expect(actions.rows()).toHaveLength(0);
      expect(calls.read).toBe(0);
    }
    const anon = harness({ kind: "anon" });
    expect((await providerStatusRoute(anon.deps)(request("GET", ""))).status).toBe(401);
  });
});

describe("PUT /settings/provider/credentials", () => {
  it("verifies, encrypts, stores and audits the token without ever returning it", async () => {
    const { deps, store, actions, logs, calls } = harness();

    const response = await save(deps);
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).not.toContain(TOKEN);
    expect(JSON.parse(text)).toMatchObject({
      provider: {
        state: "ok",
        credentials: { suffix: "1234", updatedAt: NOW.toISOString() },
      },
    });
    expect(calls.verify).toBe(1);
    expect(calls.read).toBe(1);
    const raw = store.rawCredential("vercel");
    expect(raw?.tokenEncrypted).not.toContain(TOKEN);
    expect(raw?.tokenEncrypted).toMatch(/^v1:/);

    expect(actions.rows()).toHaveLength(1);
    expect(actions.rows()[0]).toMatchObject({
      action: "provider_credential.save",
      actorKind: "session",
      actorId: "root-1",
      actorRole: "super_admin",
      via: "panel",
      targetKind: "provider_credential",
      targetId: "vercel",
      outcome: "succeeded",
    });
    expect(actions.rows()[0]?.payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(actions.rows())).not.toContain(TOKEN);
    expect(JSON.stringify(logs)).not.toContain(TOKEN);
  });

  it("refuses an admin before verifying or auditing", async () => {
    const { deps, store, actions, calls } = harness(ADMIN);

    const response = await save(deps);

    expect(response.status).toBe(403);
    expect(calls.verify).toBe(0);
    expect(store.rawCredential("vercel")).toBeNull();
    expect(actions.rows()).toHaveLength(0);
  });

  it("refuses an empty or missing token at the edge", async () => {
    const { deps, actions } = harness();

    const response = await saveProviderTokenRoute(deps)(request("PUT", "/credentials", { token: "" }));

    expect(response.status).toBe(400);
    expect(actions.rows()).toHaveLength(0);
  });

  it("does not store a token the provider refuses and audits the failure", async () => {
    const adapter: ProviderAdapter = {
      id: "vercel",
      async verify() {
        return { ok: false, reason: "invalid_credentials" };
      },
      async read() {
        return OK;
      },
    };
    const { deps, store, actions } = harness(SUPER, { adapter });

    const response = await save(deps);

    expect(response.status).toBe(400);
    expect(store.rawCredential("vercel")).toBeNull();
    expect(actions.rows().at(-1)).toMatchObject({
      action: "provider_credential.save",
      outcome: "failed",
      errorCode: "token_rejected",
    });
  });

  it("writes nothing without PROVIDER_TOKEN_KEY and audits the refusal", async () => {
    const { deps, store, actions, calls } = harness(SUPER, { key: null });

    const response = await save(deps);

    expect(response.status).toBe(400);
    expect(store.rawCredential("vercel")).toBeNull();
    expect(calls.verify).toBe(0);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "provider_credential.save",
      outcome: "failed",
      errorCode: "key_unavailable",
    });
  });
});

describe("DELETE /settings/provider/credentials", () => {
  it("clears credentials and cache and audits the action", async () => {
    const { deps, store, actions } = harness();
    await save(deps);

    const response = await clearProviderTokenRoute(deps)(request("DELETE", "/credentials"));
    const json = (await response.json()) as { provider: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(json.provider).toMatchObject({ state: "unconfigured", credentials: null });
    expect(store.rawCredential("vercel")).toBeNull();
    expect(store.rawCache("vercel")).toBeNull();
    expect(actions.rows().at(-1)).toMatchObject({
      action: "provider_credential.clear",
      targetId: "vercel",
      outcome: "succeeded",
    });
  });

  it("refuses an admin without changing anything", async () => {
    const { deps, actions } = harness(ADMIN);

    const response = await clearProviderTokenRoute(deps)(request("DELETE", "/credentials"));

    expect(response.status).toBe(403);
    expect(actions.rows()).toHaveLength(0);
  });
});
