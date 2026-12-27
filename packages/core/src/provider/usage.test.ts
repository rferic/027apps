import { describe, expect, it } from "vitest";
import { createSettingsEncryption } from "../crypto";
import {
  createInMemoryProviderStore,
  type ProviderCredentialRecord,
  type ProviderStore,
} from "./store.js";
import {
  PROVIDER_TOKEN_SLOT,
  clearProviderToken,
  readProviderConsumption,
  saveProviderToken,
  type ProviderUsageDeps,
} from "./usage.js";
import type { ProviderAdapter, ProviderReadOutcome } from "./adapter.js";

const TOKEN = "vercel_readonly_token_abcdef1234";
const MASTER = Buffer.alloc(32, 7).toString("base64");
const WRONG_MASTER = Buffer.alloc(32, 9).toString("base64");
const NOW = new Date("2026-12-26T10:00:00.000Z");
const OK: ProviderReadOutcome = {
  state: "ok",
  currency: "USD",
  charges: [{ date: "2026-12-25", amountMicros: 1_250_000 }],
  metrics: [{ key: "function_invocations", value: 42, unit: "count" }],
  errorCode: null,
};

function adapterOf(overrides: Partial<ProviderAdapter> = {}) {
  const calls = { verify: [] as string[], read: [] as string[] };
  const adapter: ProviderAdapter = {
    id: "vercel",
    async verify(token) {
      calls.verify.push(token);
      return { ok: true };
    },
    async read(input) {
      calls.read.push(input.token);
      return OK;
    },
    ...overrides,
  };
  return { adapter, calls };
}

function harness(overrides: {
  adapter?: ProviderAdapter;
  now?: () => Date;
  key?: string | null;
  store?: ReturnType<typeof createInMemoryProviderStore>;
} = {}) {
  const store = overrides.store ?? createInMemoryProviderStore();
  const { adapter, calls } = adapterOf(
    overrides.adapter ? overrides.adapter : {},
  );
  const finalAdapter = overrides.adapter ?? adapter;
  const deps: ProviderUsageDeps = {
    store,
    encryption:
      overrides.key === null
        ? null
        : createSettingsEncryption(overrides.key ?? MASTER),
    adapter: finalAdapter,
    now: overrides.now ?? (() => NOW),
  };
  return { deps, store, adapter: finalAdapter, calls };
}

describe("provider consumption without credentials", () => {
  it("asks for credentials and never calls the provider", async () => {
    const { deps, calls } = harness();

    const view = await readProviderConsumption(deps);

    expect(view.state).toBe("unconfigured");
    expect(view.writable).toBe(true);
    expect(view.credentials).toBeNull();
    expect(view.readAt).toBeNull();
    expect(view.charges).toEqual([]);
    expect(view.metrics).toEqual([]);
    expect(calls.read).toEqual([]);
    expect(calls.verify).toEqual([]);
  });
});

describe("provider token storage", () => {
  it("encrypts the token with PROVIDER_TOKEN_KEY and never returns it", async () => {
    const { deps, store, calls } = harness();

    const view = await saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" });

    const raw = store.rawCredential("vercel");
    expect(raw?.tokenEncrypted).not.toContain(TOKEN);
    expect(raw?.tokenEncrypted).toMatch(/^v1:/);
    expect(raw?.tokenSuffix).toBe("1234");
    expect(raw?.updatedBy).toBe("u1");
    await expect(
      createSettingsEncryption(MASTER).decrypt(raw!.tokenEncrypted, PROVIDER_TOKEN_SLOT),
    ).resolves.toBe(TOKEN);
    await expect(
      createSettingsEncryption(WRONG_MASTER).decrypt(raw!.tokenEncrypted, PROVIDER_TOKEN_SLOT),
    ).resolves.toBeNull();

    expect(view.credentials).toEqual({
      suffix: "1234",
      updatedAt: NOW.toISOString(),
      updatedByName: null,
    });
    expect(JSON.stringify(view)).not.toContain(TOKEN);
    expect(calls.verify).toEqual([TOKEN]);
    expect(calls.read).toEqual([TOKEN]);
    expect(view.state).toBe("ok");
    expect(JSON.stringify(store.rawCache("vercel"))).not.toContain(TOKEN);
  });

  it("rejects a token the provider refuses without storing or reading", async () => {
    const adapter: Partial<ProviderAdapter> = {
      async verify() {
        return { ok: false, reason: "invalid_credentials" };
      },
    };
    const { deps, store, calls } = harness({ adapter: adapter as ProviderAdapter });

    await expect(
      saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" }),
    ).rejects.toMatchObject({
      code: "validation_failed",
      details: { reason: "token_rejected" },
    });

    expect(store.rawCredential("vercel")).toBeNull();
    expect(calls.read).toEqual([]);
  });

  it("rejects a token when the provider does not answer the check", async () => {
    const adapter: Partial<ProviderAdapter> = {
      async verify() {
        return { ok: false, reason: "unavailable" };
      },
    };
    const { deps, store } = harness({ adapter: adapter as ProviderAdapter });

    await expect(
      saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" }),
    ).rejects.toMatchObject({
      code: "validation_failed",
      details: { reason: "provider_unavailable" },
    });
    expect(store.rawCredential("vercel")).toBeNull();
  });

  it("writes nothing without PROVIDER_TOKEN_KEY and says the section is not writable", async () => {
    const { deps, store } = harness({ key: null });

    const view = await readProviderConsumption(deps);
    expect(view.writable).toBe(false);
    expect(view.state).toBe("unconfigured");

    await expect(
      saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" }),
    ).rejects.toMatchObject({
      code: "validation_failed",
      details: { reason: "key_unavailable" },
    });
    expect(store.rawCredential("vercel")).toBeNull();
  });

  it("treats a malformed PROVIDER_TOKEN_KEY the same as a missing key", async () => {
    const { deps } = harness({ key: "not-a-32-byte-base64-key" });

    const view = await readProviderConsumption(deps);
    expect(view.writable).toBe(false);
    await expect(
      saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" }),
    ).rejects.toMatchObject({
      code: "validation_failed",
      details: { reason: "key_unavailable" },
    });
  });

  it("clears credentials and cache", async () => {
    const { deps, store, calls } = harness();
    await saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" });
    calls.read.length = 0;

    const view = await clearProviderToken(deps);

    expect(view.state).toBe("unconfigured");
    expect(view.credentials).toBeNull();
    expect(store.rawCredential("vercel")).toBeNull();
    expect(store.rawCache("vercel")).toBeNull();
    expect(calls.read).toEqual([]);
  });
});

describe("provider snapshot cache", () => {
  it("caches the last read with its timestamp and refetches after the TTL", async () => {
    let now = new Date(NOW);
    const read: ProviderReadOutcome[] = [
      OK,
      {
        state: "ok",
        currency: "USD",
        charges: [{ date: "2026-12-26", amountMicros: 2_500_000 }],
        metrics: [],
        errorCode: null,
      },
    ];
    let reads = 0;
    const adapter: ProviderAdapter = {
      id: "vercel",
      async verify() {
        return { ok: true };
      },
      async read() {
        return read[Math.min(reads++, read.length - 1)]!;
      },
    };
    const { deps, store } = harness({ adapter, now: () => now });
    await saveProviderToken(deps, { token: TOKEN, updatedBy: "u1" });
    expect(reads).toBe(1);
    const firstReadAt = now.toISOString();
    store.deleteCache("vercel");
    reads = 0;

    const first = await readProviderConsumption(deps);
    expect(first.readAt).toBe(firstReadAt);
    expect(first.charges).toEqual(OK.charges);
    expect(reads).toBe(1);

    now = new Date(NOW.getTime() + 30 * 60 * 1000);
    const cached = await readProviderConsumption(deps);
    expect(reads).toBe(1);
    expect(cached.readAt).toBe(firstReadAt);
    expect(cached.charges).toEqual(OK.charges);

    now = new Date(NOW.getTime() + 61 * 60 * 1000);
    const fresh = await readProviderConsumption(deps);
    expect(reads).toBe(2);
    expect(fresh.readAt).toBe(now.toISOString());
    expect(fresh.charges).toEqual(read[1]!.charges);
    expect(store.rawCache("vercel")?.readAt).toBe(now.toISOString());
  });

  it("does not call the provider with credentials that cannot be decrypted", async () => {
    const store = createInMemoryProviderStore();
    const encrypted = await createSettingsEncryption(WRONG_MASTER).encrypt(TOKEN, PROVIDER_TOKEN_SLOT);
    const record: ProviderCredentialRecord = {
      provider: "vercel",
      tokenEncrypted: encrypted!,
      tokenSuffix: "1234",
      updatedAt: NOW.toISOString(),
      updatedBy: "u1",
      updatedByName: "Owner",
    };
    await store.saveCredential(record);
    const { deps, calls } = harness({ store });

    const view = await readProviderConsumption(deps);

    expect(view.state).toBe("invalid_credentials");
    expect(view.errorCode).toBe("unreadable");
    expect(view.credentials).toEqual({
      suffix: "1234",
      updatedAt: NOW.toISOString(),
      updatedByName: "Owner",
    });
    expect(calls.read).toEqual([]);
  });
});

describe("provider states", () => {
  async function readWith(outcome: ProviderReadOutcome) {
    const adapter: ProviderAdapter = {
      id: "vercel",
      async verify() {
        return { ok: true };
      },
      async read() {
        return outcome;
      },
    };
    const { deps, store } = harness({ adapter });
    const credential: ProviderCredentialRecord = {
      provider: "vercel",
      tokenEncrypted: (await createSettingsEncryption(MASTER).encrypt(TOKEN, PROVIDER_TOKEN_SLOT))!,
      tokenSuffix: "1234",
      updatedAt: NOW.toISOString(),
      updatedBy: "u1",
      updatedByName: "Owner",
    };
    await store.saveCredential(credential);
    return { view: await readProviderConsumption(deps), store };
  }

  it("keeps Hobby as a plan without billing and shows its usage metrics", async () => {
    const outcome: ProviderReadOutcome = {
      state: "no_billing",
      currency: null,
      charges: [],
      metrics: [{ key: "function_invocations", value: 12, unit: "count" }],
      errorCode: null,
    };

    const { view, store } = await readWith(outcome);

    expect(view.state).toBe("no_billing");
    expect(view.charges).toEqual([]);
    expect(view.metrics).toEqual(outcome.metrics);
    expect(store.rawCache("vercel")?.state).toBe("no_billing");
  });

  it("reports no data in the range distinctly from Hobby", async () => {
    const { view } = await readWith({
      state: "no_data",
      currency: null,
      charges: [],
      metrics: [],
      errorCode: null,
    });

    expect(view.state).toBe("no_data");
  });

  it("reports invalid credentials from the provider", async () => {
    const { view } = await readWith({
      state: "invalid_credentials",
      currency: null,
      charges: [],
      metrics: [],
      errorCode: "provider_unauthorized",
    });

    expect(view.state).toBe("invalid_credentials");
    expect(view.errorCode).toBe("provider_unauthorized");
  });

  it("reports a provider error", async () => {
    const { view } = await readWith({
      state: "provider_error",
      currency: null,
      charges: [],
      metrics: [],
      errorCode: "provider_unavailable",
    });

    expect(view.state).toBe("provider_error");
    expect(view.errorCode).toBe("provider_unavailable");
  });

  it("sanitizes an unexpected adapter exception into a provider error", async () => {
    const adapter: ProviderAdapter = {
      id: "vercel",
      async verify() {
        return { ok: true };
      },
      async read() {
        throw new Error(`boom ${TOKEN}`);
      },
    };
    const store = createInMemoryProviderStore();
    await store.saveCredential({
      provider: "vercel",
      tokenEncrypted: (await createSettingsEncryption(MASTER).encrypt(TOKEN, PROVIDER_TOKEN_SLOT))!,
      tokenSuffix: "1234",
      updatedAt: NOW.toISOString(),
      updatedBy: null,
      updatedByName: null,
    });
    const deps: ProviderUsageDeps = {
      store: store as ProviderStore,
      encryption: createSettingsEncryption(MASTER),
      adapter,
      now: () => NOW,
    };

    const view = await readProviderConsumption(deps);

    expect(view.state).toBe("provider_error");
    expect(view.errorCode).toBe("provider_unavailable");
    expect(JSON.stringify(view)).not.toContain(TOKEN);
  });
});
