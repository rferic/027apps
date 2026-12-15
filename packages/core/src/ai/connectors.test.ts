import { describe, expect, it } from "vitest";
import { createSettingsEncryption, type EncryptionKeyPort } from "../crypto";
import {
  aiConnectorView,
  archiveAiConnector,
  connectorEncryptionSlot,
  createAiConnector,
  createInMemoryAiConnectorStore,
  listAiConnectors,
  probeAiConnector,
  readAiConnectorKey,
  recordAiConnectorTest,
  updateAiConnector,
  type AiConnectorDeps,
  type AiConnectorStore,
} from "./connectors";

const KEY = "sk-live-0123456789abcdefwxyz";
const MASTER = Buffer.alloc(32, 7).toString("base64");
const OTHER_MASTER = Buffer.alloc(32, 9).toString("base64");
const NOW = new Date("2026-12-14T10:00:00.000Z");

function encryptionOf(master = MASTER): EncryptionKeyPort {
  return createSettingsEncryption(master);
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    name: "OpenAI primary",
    provider: "openai" as const,
    apiKey: KEY,
    ...overrides,
  };
}

function deps(store: AiConnectorStore, options: Partial<AiConnectorDeps> = {}): AiConnectorDeps {
  return {
    store,
    encryption: encryptionOf(),
    now: () => NOW,
    ...options,
  };
}

describe("createAiConnector", () => {
  it("encrypts the key, stores only the last four and never returns the secret", async () => {
    const store = createInMemoryAiConnectorStore();
    const created = await createAiConnector(deps(store), input());

    expect(created.view.apiKeyLast4).toBe("wxyz");
    expect(created.view.keyStatus).toBe("ok");
    expect(created.view).not.toHaveProperty("apiKeyEncrypted");
    expect(created.view).not.toHaveProperty("model");
    expect(created.view).not.toHaveProperty("inputPriceMicrosPerMtok");
    expect(created.view).not.toHaveProperty("maxOutputTokens");
    expect(JSON.stringify(created.view)).not.toContain(KEY);

    const raw = store.raw()[0];
    expect(raw?.apiKeyEncrypted).not.toContain(KEY);
    expect(raw?.apiKeyEncrypted).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
    expect(await deps(store).encryption?.decrypt(raw!.apiKeyEncrypted, connectorEncryptionSlot(raw!.id))).toBe(KEY);
  });

  it("fails closed when the master key is missing, and inserts nothing", async () => {
    const store = createInMemoryAiConnectorStore();

    await expect(createAiConnector(deps(store, { encryption: null }), input())).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_key_unavailable" },
    });
    expect(store.raw()).toHaveLength(0);
  });

  it("refuses a duplicate connector name as a conflict", async () => {
    const store = createInMemoryAiConnectorStore();
    const ctx = deps(store);
    await createAiConnector(ctx, input());

    await expect(createAiConnector(ctx, input({ name: "OpenAI primary" }))).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "name_taken" },
    });
  });

  it("records the zero-retention confirmation with its date and actor", async () => {
    const store = createInMemoryAiConnectorStore();
    const created = await createAiConnector(
      deps(store),
      input({ zeroRetentionConfirmed: true, createdBy: "admin-1" }),
    );

    expect(created.view.zeroRetentionConfirmedAt).toBe(NOW.toISOString());
    expect(created.view.zeroRetentionConfirmedBy).toBe("admin-1");
  });
});

describe("readAiConnectorKey", () => {
  it("returns the plaintext to the Core only, with the masked view", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    const read = await readAiConnectorKey(deps(store), view.id);

    expect(read.apiKey).toBe(KEY);
    expect(read.connector).not.toHaveProperty("apiKeyEncrypted");
    expect(read.connector.apiKeyLast4).toBe("wxyz");
  });

  it("fails closed and marks the connector unreadable when the key rotates", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    await expect(readAiConnectorKey(deps(store, { encryption: encryptionOf(OTHER_MASTER) }), view.id)).rejects.toMatchObject(
      {
        code: "conflict",
        details: { reason: "ai_key_unavailable" },
      },
    );

    expect(store.raw()[0]?.keyStatus).toBe("unreadable");
    await expect(readAiConnectorKey(deps(store, { encryption: null }), view.id)).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_key_unavailable" },
    });
  });

  it("answers not_found for an unknown connector", async () => {
    const store = createInMemoryAiConnectorStore();
    await expect(readAiConnectorKey(deps(store), crypto.randomUUID())).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("updateAiConnector", () => {
  it("re-encrypts a new key and keeps the previous one when none arrives", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    const renamed = await updateAiConnector(deps(store), view.id, { name: "Renamed" });
    expect(renamed.view.name).toBe("Renamed");
    expect((await readAiConnectorKey(deps(store), view.id)).apiKey).toBe(KEY);

    const newKey = "sk-live-ffffffffffffffffzzzz";
    const rotated = await updateAiConnector(deps(store), view.id, { apiKey: newKey });
    expect(rotated.view.apiKeyLast4).toBe("zzzz");
    expect((await readAiConnectorKey(deps(store), view.id)).apiKey).toBe(newKey);
  });

  it("brings a no_balance connector back to active when edited", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());
    await store.setStatus(view.id, "no_balance", NOW.toISOString());

    const edited = await updateAiConnector(deps(store), view.id, { name: "Renamed after top-up" });

    expect(edited.view.status).toBe("active");
    expect(edited.view.name).toBe("Renamed after top-up");
    expect(edited.view.monthlyCapMicros).toBeNull();
  });

  it("restores an archived connector without dropping its history", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());
    const archived = await archiveAiConnector(deps(store), view.id);
    expect(archived.connector.archivedAt).not.toBeNull();

    const restored = await updateAiConnector(deps(store), view.id, { archived: false });

    expect(restored.view.archivedAt).toBeNull();
    expect((await readAiConnectorKey(deps(store), view.id)).apiKey).toBe(KEY);
  });

  it("refuses a new key when the master key is unusable", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    await expect(
      updateAiConnector(deps(store, { encryption: null }), view.id, { apiKey: "sk-live-new-key-0000" }),
    ).rejects.toMatchObject({ code: "conflict", details: { reason: "ai_key_unavailable" } });
    expect((await readAiConnectorKey(deps(store), view.id)).apiKey).toBe(KEY);
  });
});

describe("archiveAiConnector", () => {
  it("archives a connector in use and reports the references, never deleting it", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    const archived = await archiveAiConnector(
      deps(store, {
        references: async () => ({ primary: false, fallbacks: [view.id] }),
      }),
      view.id,
    );

    expect(archived.connector.archivedAt).toBe(NOW.toISOString());
    expect(archived.inUse).toBe(true);
    expect(archived.references).toEqual({ primary: false, fallbacks: [view.id] });
    expect(store.raw()).toHaveLength(1);
  });

  it("refuses to archive the only primary, because no connector would remain", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    await expect(
      archiveAiConnector(deps(store, { references: async () => ({ primary: true, fallbacks: [] }) }), view.id),
    ).rejects.toMatchObject({ code: "conflict", details: { reason: "connector_is_primary_without_fallback" } });
    expect(store.raw()[0]?.archivedAt).toBeNull();
  });

  it("allows archiving the primary when a fallback remains", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    const archived = await archiveAiConnector(
      deps(store, { references: async () => ({ primary: true, fallbacks: ["other"] }) }),
      view.id,
    );

    expect(archived.inUse).toBe(true);
    expect(archived.references.fallbacks).toEqual(["other"]);
  });
});

describe("test status", () => {
  it("records a successful test and returns a no_balance connector to active", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());
    await store.setStatus(view.id, "no_balance", NOW.toISOString());

    const result = await probeAiConnector(deps(store), view.id, async () => ({ ok: true }));

    expect(result.test).toEqual({ ok: true, error: null });
    expect(result.connector.status).toBe("active");
    expect(result.connector.keyStatus).toBe("ok");
    expect(result.connector.lastTestOk).toBe(true);
    expect(result.connector.lastTestError).toBeNull();
    expect(JSON.stringify(result)).not.toContain(KEY);
  });

  it("records a failed test with a bounded error and never the provider body", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    const result = await probeAiConnector(deps(store), view.id, async () => ({
      ok: false,
      error: `401 ${"x".repeat(400)}`,
    }));

    expect(result.test.ok).toBe(false);
    expect(result.connector.lastTestOk).toBe(false);
    expect(result.connector.lastTestError).toHaveLength(120);
  });

  it("records a failed test and fails closed when the key cannot be decrypted", async () => {
    const store = createInMemoryAiConnectorStore();
    const { view } = await createAiConnector(deps(store), input());

    await expect(
      probeAiConnector(deps(store, { encryption: encryptionOf(OTHER_MASTER) }), view.id, async () => ({ ok: true })),
    ).rejects.toMatchObject({ code: "conflict", details: { reason: "ai_key_unavailable" } });

    expect(store.raw()[0]?.keyStatus).toBe("unreadable");
    expect(store.raw()[0]?.lastTestOk).toBe(false);
  });
});

describe("listAiConnectors", () => {
  it("returns the masked views and orders archived connectors last", async () => {
    const store = createInMemoryAiConnectorStore();
    const first = await createAiConnector(deps(store), input({ name: "A", sortOrder: 2 }));
    await createAiConnector(deps(store), input({ name: "B", sortOrder: 1 }));
    await archiveAiConnector(deps(store), first.view.id);

    const list = await listAiConnectors(deps(store));

    expect(list.map((connector) => connector.name)).toEqual(["B", "A"]);
    for (const connector of list) {
      expect(connector).not.toHaveProperty("apiKeyEncrypted");
      expect(JSON.stringify(connector)).not.toContain(KEY);
    }
  });
});

describe("aiConnectorView", () => {
  it("drops the encrypted key from the record", async () => {
    const store = createInMemoryAiConnectorStore();
    const { record } = await createAiConnector(deps(store), input());
    const view = aiConnectorView(record);

    expect(view).not.toHaveProperty("apiKeyEncrypted");
    expect(JSON.stringify(view)).not.toContain(record.apiKeyEncrypted);
  });
});
