import { describe, expect, it } from "vitest";
import type { Caller, DoorDeps } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import { createInMemoryAdminActionStore } from "../api/admin-actions";
import { createSettingsEncryption } from "../crypto";
import { createInMemoryAiConnectorStore, type AiConnectorDeps } from "./connectors";
import { createInMemoryAiUsageStore } from "./usage";
import { createInMemoryAiUsageReportReader } from "./usage-report";
import {
  aiUsageRoute,
  archiveAiConnectorRoute,
  createAiConnectorRoute,
  listAiConnectorsRoute,
  testAiConnectorRoute,
  updateAiConnectorRoute,
  type AiConnectorRouteDeps,
} from "./api";

const ADMIN: Caller = { kind: "session", userId: "admin-1", role: "admin" };
const USER: Caller = { kind: "session", userId: "user-1", role: "user" };
const SERVICE: Caller = {
  kind: "service",
  keyId: "key-1",
  scopes: ["settings:read", "settings:write"],
  roleCap: "admin",
};
const KEY = "sk-live-0123456789abcdefwxyz";
const MASTER = Buffer.alloc(32, 3).toString("base64");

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

interface Harness {
  deps: AiConnectorRouteDeps;
  connectors: AiConnectorDeps;
  actions: ReturnType<typeof createInMemoryAdminActionStore>;
  usage: ReturnType<typeof createInMemoryAiUsageStore>;
}

function harness(caller: Caller = ADMIN, overrides: Partial<AiConnectorRouteDeps> = {}): Harness {
  const store = createInMemoryAiConnectorStore();
  const usage = createInMemoryAiUsageStore();
  const actions = createInMemoryAdminActionStore();
  const door: DoorDeps = { rateLimitStorage: counting(), logger: () => {} };
  const connectors: AiConnectorDeps = {
    store,
    encryption: createSettingsEncryption(MASTER),
    usage,
  };
  const deps: AiConnectorRouteDeps = {
    door,
    auth: async () => caller,
    connectors,
    actions,
    usageReport: createInMemoryAiUsageReportReader(usage, connectors.store),
    ...overrides,
  };
  return { deps, connectors, actions, usage };
}

function body(overrides: Record<string, unknown> = {}) {
  return {
    name: "OpenAI",
    provider: "openai",
    api_key: KEY,
    zero_retention_confirmed: true,
    ...overrides,
  };
}

function request(method: string, path: string, payload?: unknown): Request {
  return new Request(`http://local/api/v1/settings/ai/connectors${path}`, {
    method,
    headers: payload === undefined ? {} : { "content-type": "application/json" },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
}

async function create(deps: AiConnectorRouteDeps, payload = body()) {
  const response = await createAiConnectorRoute(deps)(request("POST", "", payload));
  const json = (await response.json()) as { connector: { id: string; name: string } };
  return { response, json };
}

describe("GET /settings/ai/connectors", () => {
  it("lists the masked connectors and the month's spend, never the key", async () => {
    const { deps } = harness();
    await create(deps);

    const response = await listAiConnectorsRoute(deps)(request("GET", ""));
    const json = (await response.json()) as { connectors: Record<string, unknown>[] };

    expect(response.status).toBe(200);
    expect(json.connectors).toHaveLength(1);
    expect(json.connectors[0]).toMatchObject({ apiKeyLast4: "wxyz", keyStatus: "ok", monthlySpentMicros: 0 });
    expect(json.connectors[0]).not.toHaveProperty("apiKeyEncrypted");
    expect(JSON.stringify(json)).not.toContain(KEY);
  });

  it("refuses a plain user and an anonymous caller", async () => {
    const { deps } = harness(USER);
    expect((await listAiConnectorsRoute(deps)(request("GET", ""))).status).toBe(403);

    const anon = harness({ kind: "anon" });
    expect((await listAiConnectorsRoute(anon.deps)(request("GET", ""))).status).toBe(401);
  });
});

describe("POST /settings/ai/connectors", () => {
  it("creates the connector and leaves its admin_actions row", async () => {
    const { deps, actions } = harness();

    const { response, json } = await create(deps);

    expect(response.status).toBe(201);
    expect(json.connector).toMatchObject({ name: "OpenAI", apiKeyLast4: "wxyz" });
    expect(JSON.stringify(json)).not.toContain(KEY);

    expect(actions.rows()).toHaveLength(1);
    expect(actions.rows()[0]).toMatchObject({
      action: "ai_connector.create",
      actorKind: "session",
      actorId: "admin-1",
      actorRole: "admin",
      via: "panel",
      targetKind: "ai_connector",
      targetId: json.connector.id,
      outcome: "succeeded",
    });
    expect(actions.rows()[0]?.payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(actions.rows()[0]?.payloadHash).not.toContain(KEY);
  });

  it("records via api for a service key", async () => {
    const { deps, actions } = harness(SERVICE);

    await create(deps);

    expect(actions.rows()[0]).toMatchObject({ actorKind: "service", actorId: "key-1", via: "api" });
  });

  it("refuses an unknown provider before writing or auditing", async () => {
    const { deps, actions } = harness();

    const response = await createAiConnectorRoute(deps)(request("POST", "", body({ provider: "cohere" })));

    expect(response.status).toBe(400);
    expect(actions.rows()).toHaveLength(0);
  });

  it.each(["anthropic", "openrouter"])("accepts the %s provider", async (provider) => {
    const { deps } = harness();

    const response = await createAiConnectorRoute(deps)(
      request("POST", "", body({ name: `Connector ${provider}`, provider })),
    );
    const json = (await response.json()) as { connector: { provider: string } };

    expect(response.status).toBe(201);
    expect(json.connector.provider).toBe(provider);
  });

  it("requires the zero-retention confirmation", async () => {
    const { deps } = harness();

    const response = await createAiConnectorRoute(deps)(request("POST", "", body({ zero_retention_confirmed: false })));

    expect(response.status).toBe(400);
  });

  it("refuses a plain user without writing an audit row", async () => {
    const { deps, actions } = harness(USER);

    const response = await createAiConnectorRoute(deps)(request("POST", "", body()));

    expect(response.status).toBe(403);
    expect(actions.rows()).toHaveLength(0);
  });
});

describe("PATCH /settings/ai/connectors/{id}", () => {
  it("updates the connector and audits the write", async () => {
    const { deps, actions } = harness();
    const { json } = await create(deps);

    const response = await updateAiConnectorRoute(deps)(request("PATCH", `/${json.connector.id}`, { name: "OpenAI renamed", monthly_cap_micros: 1000 }), json.connector.id);
    const patched = (await response.json()) as { connector: { name: string; monthlyCapMicros: number } };

    expect(response.status).toBe(200);
    expect(patched.connector.name).toBe("OpenAI renamed");
    expect(patched.connector.monthlyCapMicros).toBe(1000);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.update",
      targetId: json.connector.id,
      outcome: "succeeded",
    });
  });

  it("answers not_found and audits the failed attempt for an unknown target", async () => {
    const { deps, actions } = harness();
    const id = crypto.randomUUID();

    const response = await updateAiConnectorRoute(deps)(request("PATCH", `/${id}`, { name: "Nope" }), id);

    expect(response.status).toBe(404);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.update",
      targetId: id,
      outcome: "failed",
      errorCode: "not_found",
    });
  });

  it("refuses an invalid id as a validation error", async () => {
    const { deps } = harness();
    const response = await updateAiConnectorRoute(deps)(request("PATCH", "/not-a-uuid", { name: "Nope" }), "not-a-uuid");
    expect(response.status).toBe(400);
  });

  it("restores an archived connector with archived: false and audits the update", async () => {
    const { deps, connectors, actions } = harness();
    const { json } = await create(deps);
    await archiveAiConnectorRoute(deps)(request("DELETE", `/${json.connector.id}`), json.connector.id);

    const response = await updateAiConnectorRoute(
      deps,
    )(request("PATCH", `/${json.connector.id}`, { archived: false }), json.connector.id);
    const body = (await response.json()) as { connector: { archivedAt: string | null } };

    expect(response.status).toBe(200);
    expect(body.connector.archivedAt).toBeNull();
    await expect(connectors.store.get(json.connector.id)).resolves.toMatchObject({ archivedAt: null });
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.update",
      targetId: json.connector.id,
      outcome: "succeeded",
    });
  });
});

describe("DELETE /settings/ai/connectors/{id}", () => {
  it("archives a connector in use and reports it", async () => {
    const { deps, connectors, actions } = harness();
    const { json } = await create(deps);
    connectors.references = async () => ({ primary: false, fallbacks: [json.connector.id] });

    const response = await archiveAiConnectorRoute(deps)(request("DELETE", `/${json.connector.id}`), json.connector.id);
    const archived = (await response.json()) as {
      connector: { archivedAt: string | null };
      archived: boolean;
      inUse: boolean;
      references: { primary: boolean; fallbacks: string[] };
    };

    expect(response.status).toBe(200);
    expect(archived.connector.archivedAt).not.toBeNull();
    expect(archived.archived).toBe(true);
    expect(archived.inUse).toBe(true);
    expect(archived.references).toEqual({ primary: false, fallbacks: [json.connector.id] });
    expect(actions.rows().at(-1)).toMatchObject({ action: "ai_connector.archive", outcome: "succeeded" });
  });

  it("refuses the only primary and audits it as failed", async () => {
    const { deps, connectors, actions } = harness();
    const { json } = await create(deps);
    connectors.references = async () => ({ primary: true, fallbacks: [] });

    const response = await archiveAiConnectorRoute(deps)(request("DELETE", `/${json.connector.id}`), json.connector.id);

    expect(response.status).toBe(409);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.archive",
      outcome: "failed",
      errorCode: "connector_is_primary_without_fallback",
    });
  });
});

describe("POST /settings/ai/connectors/{id}/test", () => {
  it("probes with the decrypted key, records the result and audits the test", async () => {
    const { deps, actions } = harness();
    const { json } = await create(deps);
    const seen: string[] = [];
    deps.probe = async ({ apiKey, connector }) => {
      seen.push(apiKey, connector.id);
      return { ok: true };
    };

    const response = await testAiConnectorRoute(deps)(request("POST", `/${json.connector.id}/test`), json.connector.id);
    const body = (await response.json()) as {
      connector: { lastTestOk: boolean | null };
      test: { ok: boolean; error: string | null };
    };

    expect(response.status).toBe(200);
    expect(seen).toEqual([KEY, json.connector.id]);
    expect(body.test).toEqual({ ok: true, error: null });
    expect(body.connector.lastTestOk).toBe(true);
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.test",
      targetId: json.connector.id,
      outcome: "succeeded",
    });
  });

  it("records a failed probe as failed and bounds the error", async () => {
    const { deps, actions } = harness();
    const { json } = await create(deps);
    deps.probe = async () => ({ ok: false, error: `402 ${"x".repeat(300)}` });

    const response = await testAiConnectorRoute(deps)(request("POST", `/${json.connector.id}/test`), json.connector.id);
    const body = (await response.json()) as { test: { ok: boolean; error: string | null } };

    expect(response.status).toBe(200);
    expect(body.test.ok).toBe(false);
    expect(body.test.error).toHaveLength(120);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.test",
      outcome: "failed",
      errorCode: "test_failed",
    });
  });

  it("records the probe as unavailable while no gateway is wired", async () => {
    const { deps, actions } = harness();
    const { json } = await create(deps);

    const response = await testAiConnectorRoute(deps)(request("POST", `/${json.connector.id}/test`), json.connector.id);
    const body = (await response.json()) as { test: { ok: boolean; error: string | null } };

    expect(response.status).toBe(200);
    expect(body.test).toEqual({ ok: false, error: "probe_unavailable" });
    expect(actions.rows().at(-1)).toMatchObject({ action: "ai_connector.test", outcome: "failed" });
  });

  it("fails closed when the key cannot be decrypted and audits the failure", async () => {
    const { deps, actions } = harness();
    const { json } = await create(deps);
    deps.connectors = { ...deps.connectors, encryption: createSettingsEncryption(Buffer.alloc(32, 8).toString("base64")) };
    deps.probe = async () => ({ ok: true });

    const response = await testAiConnectorRoute(deps)(request("POST", `/${json.connector.id}/test`), json.connector.id);

    expect(response.status).toBe(409);
    expect(actions.rows().at(-1)).toMatchObject({
      action: "ai_connector.test",
      outcome: "failed",
      errorCode: "ai_key_unavailable",
    });
  });
});

describe("GET /settings/ai/usage", () => {
  function usageRequest(query = ""): Request {
    return new Request(`http://local/api/v1/settings/ai/usage${query}`, { method: "GET" });
  }

  it("returns metadata rows, filters and monthly totals without any key material", async () => {
    const { deps, usage } = harness();
    const { json } = await create(deps);
    usage.seed({
      connectorId: json.connector.id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1200,
      outputTokens: 300,
      estimatedMicros: 216000,
      costMicros: 150000,
      outcome: "ok",
      createdAt: "2026-12-10T10:00:00.000Z",
    });
    usage.seed({
      connectorId: json.connector.id,
      model: "gpt-5-mini",
      moduleKey: "notnow",
      operation: "suggest",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 216000,
      costMicros: 0,
      outcome: "cap_blocked",
      createdAt: "2026-12-11T10:00:00.000Z",
    });

    const response = await aiUsageRoute(deps)(usageRequest());
    const body = (await response.json()) as {
      rows: Array<{ moduleKey: string; outcome: string; connectorName: string; inputTokens: number }>;
      total: number;
      modules: string[];
      connectors: Array<{ name: string; provider: string }>;
      monthly: {
        byConnector: Array<{ connectorName: string; calls: number; costMicros: number }>;
        byModule: Array<{ moduleKey: string; calls: number; costMicros: number }>;
      };
      limit: number;
      offset: number;
    };

    expect(response.status).toBe(200);
    expect(body.total).toBe(2);
    expect(body.rows.map((row) => row.moduleKey)).toEqual(["notnow", "finances"]);
    expect(body.rows[0]).toMatchObject({ outcome: "cap_blocked", connectorName: "OpenAI" });
    expect(body.modules).toEqual(["finances", "notnow"]);
    expect(body.connectors).toEqual([{ id: json.connector.id, name: "OpenAI", provider: "openai" }]);
    expect(body.monthly.byConnector[0]).toMatchObject({
      connectorName: "OpenAI",
      calls: 2,
      costMicros: 150000,
    });
    expect(body.monthly.byModule).toHaveLength(2);
    expect(body.limit).toBe(50);
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect(JSON.stringify(body)).not.toContain("apiKeyLast4");
  });

  it("filters by module, connector, outcome and date range, and pages the result", async () => {
    const { deps, usage } = harness();
    const { json } = await create(deps);
    usage.seed({
      connectorId: json.connector.id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 0,
      costMicros: 100,
      outcome: "ok",
      createdAt: "2026-12-10T10:00:00.000Z",
    });
    usage.seed({
      connectorId: json.connector.id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 0,
      costMicros: 0,
      outcome: "error",
      createdAt: "2026-12-12T10:00:00.000Z",
    });
    usage.seed({
      connectorId: json.connector.id,
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 0,
      costMicros: 200,
      outcome: "ok",
      createdAt: "2026-11-30T23:00:00.000Z",
    });

    const filtered = await aiUsageRoute(deps)(
      usageRequest(
        `?module_key=finances&connector_id=${json.connector.id}&outcome=ok&from=2026-12-01&to=2026-12-31&limit=1&offset=0`,
      ),
    );
    const body = (await filtered.json()) as {
      rows: Array<{ costMicros: number }>;
      total: number;
      limit: number;
      offset: number;
    };

    expect(body.total).toBe(1);
    expect(body.rows).toEqual([expect.objectContaining({ costMicros: 100 })]);
    expect(body.limit).toBe(1);
    expect(body.offset).toBe(0);

    const bad = await aiUsageRoute(deps)(usageRequest("?from=not-a-date"));
    expect(bad.status).toBe(400);
    const unknownOutcome = await aiUsageRoute(deps)(usageRequest("?outcome=nope"));
    expect(unknownOutcome.status).toBe(400);
  });

  it("refuses a plain user and an anonymous caller", async () => {
    const user = harness(USER);
    expect((await aiUsageRoute(user.deps)(usageRequest())).status).toBe(403);
    const anon = harness({ kind: "anon" });
    expect((await aiUsageRoute(anon.deps)(usageRequest())).status).toBe(401);
  });
});
