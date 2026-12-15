import { describe, expect, it } from "vitest";
import type { Caller, DoorDeps } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import { createInMemoryAdminActionStore } from "../api/admin-actions";
import { createSettingsEncryption } from "../crypto";
import { createInMemoryAiConnectorStore, createAiConnector, type AiConnectorDeps } from "./connectors";
import { createInMemoryAiUsageStore } from "./usage";
import { createInMemoryAiUsageReportReader } from "./usage-report";
import { aiProviderUrl } from "./gateway";
import {
  AI_PROVIDER_CURATED_MODELS,
  AI_PROVIDER_PROBE_MODELS,
  aiProviderModelsUrl,
  fetchAiProviderModels,
  listAiProviderModels,
  readAiConnectorModels,
  type AiTransport,
} from "./models";
import { listAiConnectorModelsRoute, type AiConnectorRouteDeps } from "./api";

const KEY = "sk-live-0123456789abcdefwxyz";
const MASTER = Buffer.alloc(32, 4).toString("base64");
const NOW = new Date("2026-12-15T10:00:00.000Z");

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
}

function fakeTransport(handler: (call: Call) => Response | Promise<Response>): {
  transport: AiTransport;
  calls: Call[];
} {
  const calls: Call[] = [];
  const transport: AiTransport = async (input, init = {}) => {
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const call: Call = { url: String(input), method: init.method ?? "GET", headers };
    calls.push(call);
    return handler(call);
  };
  return { transport, calls };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("provider model catalogue metadata", () => {
  it("sets a cheap probe model per provider and a recommended curated model first", () => {
    expect(AI_PROVIDER_PROBE_MODELS).toEqual({
      openai: "gpt-5-nano",
      gemini: "gemini-2.5-flash-lite",
      opencode_console: "glm-5.3-flash",
      anthropic: "claude-haiku-4-5",
      openrouter: "openai/gpt-4.1-mini",
    });
    for (const provider of [
      "openai",
      "gemini",
      "anthropic",
      "openrouter",
      "opencode_console",
    ] as const) {
      const models = AI_PROVIDER_CURATED_MODELS[provider];
      expect(models.length).toBeGreaterThan(0);
      expect(models[0]?.recommended, provider).toBe(true);
      expect(models[0]?.model, provider).toBe(AI_PROVIDER_PROBE_MODELS[provider]);
      expect(models[0]?.input_price_micros_per_mtok, provider).toBeGreaterThan(0);
      expect(models[0]?.output_price_micros_per_mtok, provider).toBeGreaterThan(0);
    }
  });

  it("uses only the fixed provider hosts for model lists", () => {
    expect(aiProviderModelsUrl("openai")).toBe("https://api.openai.com/v1/models");
    expect(aiProviderModelsUrl("gemini")).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models",
    );
    expect(aiProviderModelsUrl("opencode_console")).toBe(
      "https://opencode.ai/inference/v1/models",
    );
    expect(aiProviderModelsUrl("anthropic")).toBe("https://api.anthropic.com/v1/models");
    expect(aiProviderModelsUrl("openrouter")).toBe("https://openrouter.ai/api/v1/models");
    // Inference URLs stay fixed to the same hosts.
    for (const provider of ["openai", "gemini", "opencode_console", "anthropic", "openrouter"] as const) {
      expect(aiProviderUrl(provider, "model").startsWith("https://")).toBe(true);
    }
  });
});

describe("fetchAiProviderModels", () => {
  it("normalizes OpenCode Console's OpenAI-shaped list with metadata and curated pricing", async () => {
    const fake = fakeTransport(() =>
      jsonResponse(200, {
        data: [
          { id: "glm-5.3-flash", label: "GLM 5.3 Flash", context_length: 128000, max_tokens: 16000 },
          { id: "other/model", name: "Other Model", max_input_tokens: 64000, max_output_tokens: 4000 },
        ],
      }),
    );

    const models = await fetchAiProviderModels("opencode_console", KEY, fake.transport);

    expect(fake.calls[0]?.url).toBe("https://opencode.ai/inference/v1/models");
    expect(fake.calls[0]?.method).toBe("GET");
    expect(fake.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(models[0]).toMatchObject({
      model: "glm-5.3-flash",
      recommended: true,
      input_price_micros_per_mtok: 100_000,
      max_input_tokens: 128000,
      max_output_tokens: 16000,
    });
    expect(models[1]).toMatchObject({
      model: "other/model",
      max_input_tokens: 64000,
      max_output_tokens: 4000,
    });
    expect(models[1]?.input_price_micros_per_mtok).toBeUndefined();
  });

  it("normalizes OpenAI's list and enriches known models from the curated table", async () => {
    const fake = fakeTransport(() =>
      jsonResponse(200, {
        object: "list",
        data: [
          { id: "davinci", owned_by: "openai" },
          { id: "gpt-5-nano", owned_by: "openai" },
        ],
      }),
    );

    const models = await fetchAiProviderModels("openai", KEY, fake.transport);

    expect(fake.calls[0]?.url).toBe("https://api.openai.com/v1/models");
    expect(models.map((option) => option.model)).toEqual(["gpt-5-nano", "davinci"]);
    expect(models[0]).toMatchObject({
      recommended: true,
      input_price_micros_per_mtok: 50_000,
      output_price_micros_per_mtok: 400_000,
    });
    expect(models[1]?.input_price_micros_per_mtok).toBeUndefined();
  });

  it("uses Anthropic's x-api-key and version headers", async () => {
    const fake = fakeTransport(() =>
      jsonResponse(200, {
        data: [{ id: "claude-haiku-4-5", display_name: "Claude Haiku 4.5" }],
      }),
    );

    const models = await fetchAiProviderModels("anthropic", KEY, fake.transport);

    expect(fake.calls[0]?.url).toBe("https://api.anthropic.com/v1/models");
    expect(fake.calls[0]?.headers["x-api-key"]).toBe(KEY);
    expect(fake.calls[0]?.headers["anthropic-version"]).toBe("2023-06-01");
    expect(models[0]).toMatchObject({ model: "claude-haiku-4-5", label: "Claude Haiku 4.5" });
  });

  it("uses Gemini's header key (never in the URL), strips models/ and keeps limits", async () => {
    const fake = fakeTransport(() =>
      jsonResponse(200, {
        models: [
          {
            name: "models/gemini-2.5-flash-lite",
            displayName: "Gemini 2.5 Flash-Lite",
            inputTokenLimit: 1048576,
            outputTokenLimit: 65536,
            supportedGenerationMethods: ["generateContent"],
          },
          {
            name: "models/text-embedding-004",
            supportedGenerationMethods: ["embedContent"],
          },
        ],
      }),
    );

    const models = await fetchAiProviderModels("gemini", KEY, fake.transport);

    expect(fake.calls[0]?.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models",
    );
    expect(fake.calls[0]?.url).not.toContain(KEY);
    expect(fake.calls[0]?.headers["x-goog-api-key"]).toBe(KEY);
    expect(fake.calls[0]?.headers.authorization).toBeUndefined();
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      model: "gemini-2.5-flash-lite",
      label: "Gemini 2.5 Flash-Lite",
      max_input_tokens: 1048576,
      max_output_tokens: 65536,
      recommended: true,
    });
  });

  it("converts OpenRouter prices per token into micros per Mtok", async () => {
    const fake = fakeTransport(() =>
      jsonResponse(200, {
        data: [
          {
            id: "openai/gpt-4.1-mini",
            name: "OpenAI: GPT-4.1 mini",
            context_length: 1047576,
            pricing: { prompt: "0.0000004", completion: "0.0000016" },
            top_provider: { max_completion_tokens: 32768 },
          },
          {
            id: "acme/unknown",
            name: "Acme Unknown",
            pricing: { prompt: "0.00000015", completion: "0.0000006" },
          },
        ],
      }),
    );

    const models = await fetchAiProviderModels("openrouter", KEY, fake.transport);

    expect(fake.calls[0]?.url).toBe("https://openrouter.ai/api/v1/models");
    expect(fake.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(models[0]).toMatchObject({
      model: "openai/gpt-4.1-mini",
      input_price_micros_per_mtok: 400_000,
      output_price_micros_per_mtok: 1_600_000,
      max_input_tokens: 1047576,
      max_output_tokens: 32768,
      recommended: true,
    });
    expect(models[1]).toMatchObject({
      model: "acme/unknown",
      input_price_micros_per_mtok: 150_000,
      output_price_micros_per_mtok: 600_000,
    });
  });
});

describe("listAiProviderModels fallback and secrecy", () => {
  it("returns the curated list when the provider call fails or returns nothing", async () => {
    const failing = fakeTransport(() => jsonResponse(401, { error: `bad key ${KEY}` }));
    const failed = await listAiProviderModels("openai", KEY, failing.transport);
    expect(failed).toMatchObject({ provider: "openai", source: "curated" });
    expect(failed.models[0]?.model).toBe("gpt-5-nano");
    expect(JSON.stringify(failed)).not.toContain(KEY);

    const empty = fakeTransport(() => jsonResponse(200, { data: [] }));
    const emptyCatalog = await listAiProviderModels("anthropic", KEY, empty.transport);
    expect(emptyCatalog).toMatchObject({ provider: "anthropic", source: "curated" });
    expect(emptyCatalog.models[0]?.model).toBe("claude-haiku-4-5");

    const throwing: AiTransport = async () => {
      throw new Error("network down");
    };
    const offline = await listAiProviderModels("gemini", KEY, throwing);
    expect(offline).toMatchObject({ provider: "gemini", source: "curated" });
  });

  it("returns source provider when the provider answers with models", async () => {
    const fake = fakeTransport(() => jsonResponse(200, { data: [{ id: "custom-model" }] }));
    const catalog = await listAiProviderModels("openai", KEY, fake.transport);
    expect(catalog).toEqual({
      provider: "openai",
      source: "provider",
      models: [{ model: "custom-model" }],
    });
  });
});

describe("readAiConnectorModels and the admin route", () => {
  const ADMIN: Caller = { kind: "session", userId: "admin-1", role: "admin" };
  const USER: Caller = { kind: "session", userId: "user-1", role: "user" };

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

  async function setup(caller: Caller = ADMIN) {
    const store = createInMemoryAiConnectorStore({ now: () => NOW });
    const usage = createInMemoryAiUsageStore();
    const connectors: AiConnectorDeps = {
      store,
      encryption: createSettingsEncryption(MASTER),
      now: () => NOW,
    };
    const { view } = await createAiConnector(connectors, {
      name: "OpenAI",
      provider: "openai",
      apiKey: KEY,
    });
    const deps: AiConnectorRouteDeps = {
      door: { rateLimitStorage: counting(), logger: () => {} } satisfies DoorDeps,
      auth: async () => caller,
      connectors,
      actions: createInMemoryAdminActionStore(),
      usageReport: createInMemoryAiUsageReportReader(usage, store),
    };
    return { view, deps, store };
  }

  it("decrypts the key, uses the fixed host and never returns the key", async () => {
    const seen: Call[] = [];
    const { view, store, deps } = await setup();
    const fake = fakeTransport((call) => {
      seen.push(call);
      return jsonResponse(200, { data: [{ id: "gpt-5-nano" }] });
    });
    (deps as { modelsTransport?: AiTransport }).modelsTransport = fake.transport;

    const response = await listAiConnectorModelsRoute(deps)(
      new Request(`http://local/api/v1/settings/ai/connectors/${view.id}/models`),
      view.id,
    );
    const body = (await response.json()) as {
      provider: string;
      source: string;
      models: Array<{ model: string }>;
    };

    expect(response.status).toBe(200);
    expect(seen[0]?.url).toBe("https://api.openai.com/v1/models");
    expect(seen[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(body).toMatchObject({
      provider: "openai",
      source: "provider",
      models: [{ model: "gpt-5-nano" }],
    });
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect(store.raw()[0]?.apiKeyEncrypted).not.toContain(KEY);
  });

  it("falls back to the curated list on provider errors and keeps admin-only access", async () => {
    const { view, deps } = await setup();
    const fake = fakeTransport(() => jsonResponse(500, { error: "down" }));
    (deps as { modelsTransport?: AiTransport }).modelsTransport = fake.transport;

    const response = await listAiConnectorModelsRoute(deps)(
      new Request(`http://local/api/v1/settings/ai/connectors/${view.id}/models`),
      view.id,
    );
    const body = (await response.json()) as { source: string; models: unknown[] };

    expect(response.status).toBe(200);
    expect(body.source).toBe("curated");
    expect(body.models.length).toBeGreaterThan(0);

    const user = await setup(USER);
    expect(
      (
        await listAiConnectorModelsRoute(user.deps)(
          new Request(`http://local/api/v1/settings/ai/connectors/${user.view.id}/models`),
          user.view.id,
        )
      ).status,
    ).toBe(403);
  });

  it("fails closed and marks the key unreadable when decryption fails", async () => {
    const { view, store, deps } = await setup();
    deps.connectors = {
      ...deps.connectors,
      encryption: createSettingsEncryption(Buffer.alloc(32, 9).toString("base64")),
    };
    const fake = fakeTransport(() => jsonResponse(200, { data: [{ id: "gpt-5-nano" }] }));
    (deps as { modelsTransport?: AiTransport }).modelsTransport = fake.transport;

    const response = await listAiConnectorModelsRoute(deps)(
      new Request(`http://local/api/v1/settings/ai/connectors/${view.id}/models`),
      view.id,
    );

    expect(response.status).toBe(409);
    expect(fake.calls).toHaveLength(0);
    expect(store.raw()[0]?.keyStatus).toBe("unreadable");
    await expect(readAiConnectorModels(deps.connectors, view.id, fake.transport)).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_key_unavailable" },
    });
  });
});
