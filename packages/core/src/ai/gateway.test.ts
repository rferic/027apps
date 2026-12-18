import { describe, expect, it } from "vitest";
import type { Caller, DoorDeps } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import { createInMemoryAdminActionStore } from "../api/admin-actions";
import { createSettingsEncryption, type EncryptionKeyPort } from "../crypto";
import {
  createAiConnector,
  createInMemoryAiConnectorStore,
  type AiConnectorDeps,
  type AiConnectorStore,
  type AiConnectorView,
} from "./connectors";
import { aiUsageCallCostMicros, createInMemoryAiUsageStore } from "./usage";
import { createInMemoryAiUsageReportReader } from "./usage-report";
import {
  AI_PROVIDER_HOSTS,
  aiProviderUrl,
  createAiGateway,
  createProviderAdapter,
  type AiTransport,
} from "./gateway";
import { testAiConnectorRoute, type AiConnectorRouteDeps } from "./api";

const KEY = "sk-live-0123456789abcdefwxyz";
const MASTER = Buffer.alloc(32, 7).toString("base64");
const OTHER_MASTER = Buffer.alloc(32, 9).toString("base64");
const NOW = new Date("2026-12-14T10:00:00.000Z");

const ROWS = {
  statement: { period_start: "2026-11-01", period_end: "2026-11-30", currency: "EUR" },
  movements: [{ occurred_on: "2026-11-03", amount_minor: -1250, concept: "MERCADONA" }],
  warnings: [],
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function chatCompletion(content: unknown, options: { model?: string; prompt?: number; completion?: number } = {}) {
  return jsonResponse(200, {
    model: options.model ?? "gpt-5",
    choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }],
    usage: {
      prompt_tokens: options.prompt ?? 40,
      completion_tokens: options.completion ?? 20,
    },
  });
}

function chatMessage(
  message: Record<string, unknown>,
  options: { model?: string; prompt?: number; completion?: number } = {},
) {
  return jsonResponse(200, {
    model: options.model ?? "gpt-5",
    choices: [{ message }],
    usage: {
      prompt_tokens: options.prompt ?? 40,
      completion_tokens: options.completion ?? 20,
    },
  });
}

function geminiCompletion(content: unknown, options: { model?: string; prompt?: number; completion?: number } = {}) {
  return jsonResponse(200, {
    modelVersion: options.model ?? "gemini-2.5-flash",
    candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] } }],
    usageMetadata: {
      promptTokenCount: options.prompt ?? 40,
      candidatesTokenCount: options.completion ?? 20,
    },
  });
}

function anthropicCompletion(
  content: unknown,
  options: { model?: string; input?: number; output?: number } = {},
) {
  return jsonResponse(200, {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: options.model ?? "claude-sonnet-4-5",
    content: [
      { type: "text", text: JSON.stringify(content) },
      { type: "thinking", thinking: "ignored block" },
    ],
    usage: {
      input_tokens: options.input ?? 40,
      output_tokens: options.output ?? 20,
    },
  });
}

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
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
    const call: Call = {
      url: String(input),
      method: init.method ?? "GET",
      headers,
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return handler(call);
  };
  return { transport, calls };
}

const CONNECTOR_MODELS = new Map<string, string>();

function selectionFor(
  connectorId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    connectorId,
    model: CONNECTOR_MODELS.get(connectorId) ?? "gpt-5",
    inputPriceMicrosPerMtok: 1_000_000,
    outputPriceMicrosPerMtok: 1_000_000,
    maxInputTokens: 1000,
    maxOutputTokens: 100,
    ...overrides,
  };
}

async function connector(
  store: AiConnectorStore,
  overrides: Record<string, unknown> = {},
): Promise<AiConnectorView> {
  const model = typeof overrides.model === "string" ? overrides.model : "gpt-5";
  const {
    model: _model,
    inputPriceMicrosPerMtok: _inputPrice,
    outputPriceMicrosPerMtok: _outputPrice,
    maxInputTokens: _maxInput,
    maxOutputTokens: _maxOutput,
    ...rest
  } = overrides;
  const { view } = await createAiConnector(
    {
      store,
      encryption: createSettingsEncryption(MASTER),
      now: () => NOW,
    },
    {
      name: "OpenAI primary",
      provider: "openai" as const,
      apiKey: KEY,
      ...rest,
    },
  );
  CONNECTOR_MODELS.set(view.id, model);
  return view;
}

function harness(transport: AiTransport, options: { encryption?: EncryptionKeyPort | null; now?: () => Date } = {}) {
  const store = createInMemoryAiConnectorStore({ now: () => NOW });
  const usage = createInMemoryAiUsageStore();
  const connectors: AiConnectorDeps = {
    store,
    encryption:
      options.encryption === undefined ? createSettingsEncryption(MASTER) : options.encryption,
    now: options.now ?? (() => NOW),
  };
  const gateway = createAiGateway({
    connectors,
    usage,
    now: options.now ?? (() => NOW),
    transport,
  });
  return { store, usage, connectors, gateway };
}

function extractInput(primary: string, fallbacks: string[] = []) {
  return {
    moduleKey: "finances",
    operation: "extract_statement",
    selection: {
      primary: selectionFor(primary),
      fallbacks: fallbacks.map((id) => selectionFor(id)),
    },
    document: { system: "Extract bank movements as JSON.", user: "statement text" },
    schema: {
      type: "object",
      properties: { movements: { type: "array" } },
    },
  };
}

describe("aiUsageCallCostMicros", () => {
  it("bills real tokens with the connector prices, rounding each term up", () => {
    expect(
      aiUsageCallCostMicros(
        { inputPriceMicrosPerMtok: 3_000_000, outputPriceMicrosPerMtok: 15_000_000 },
        { inputTokens: 1234, outputTokens: 567 },
      ),
    ).toBe(Math.ceil((1234 * 3_000_000) / 1_000_000) + Math.ceil((567 * 15_000_000) / 1_000_000));
  });
});

describe("AI gateway providers", () => {
  it("uses the OpenAI fixed host with its chat completions payload and returns validated rows", async () => {
    const openai = fakeTransport(() => chatCompletion(ROWS));
    const { store, usage, gateway } = harness(openai.transport);
    const primary = await connector(store);

    const result = await gateway.extract(extractInput(primary.id));

    expect(openai.calls).toHaveLength(1);
    expect(openai.calls[0]?.url).toBe(`https://${AI_PROVIDER_HOSTS.openai}/v1/chat/completions`);
    expect(openai.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(openai.calls[0]?.body).toMatchObject({
      model: "gpt-5",
      temperature: 0,
      max_completion_tokens: 100,
      messages: [
        { role: "system", content: "Extract bank movements as JSON." },
        { role: "user", content: "statement text" },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "response", strict: true, schema: { type: "object" } },
      },
    });
    expect(result).toMatchObject({
      json: ROWS,
      connectorId: primary.id,
      model: "gpt-5",
      usage: { inputTokens: 40, outputTokens: 20, costMicros: 60 },
    });
    expect(usage.rows()).toHaveLength(1);
    expect(usage.rows()[0]).toMatchObject({
      connectorId: primary.id,
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 40,
      outputTokens: 20,
      estimatedMicros: 1100,
      costMicros: 60,
      outcome: "ok",
    });
  });

  it("uses Gemini's generateContent payload shape with its fixed host and header key", async () => {
    const gemini = fakeTransport(() => geminiCompletion(ROWS));
    const { store, gateway } = harness(gemini.transport);
    const primary = await connector(store, {
      name: "Gemini primary",
      provider: "gemini",
      model: "gemini-2.5-flash",
    });

    const result = await gateway.extract(extractInput(primary.id));

    expect(gemini.calls).toHaveLength(1);
    expect(gemini.calls[0]?.url).toBe(
      `https://${AI_PROVIDER_HOSTS.gemini}/v1beta/models/gemini-2.5-flash:generateContent`,
    );
    expect(gemini.calls[0]?.headers["x-goog-api-key"]).toBe(KEY);
    expect(gemini.calls[0]?.headers.authorization).toBeUndefined();
    expect(gemini.calls[0]?.body).toMatchObject({
      systemInstruction: { parts: [{ text: "Extract bank movements as JSON." }] },
      contents: [{ role: "user", parts: [{ text: "statement text" }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 100,
        responseMimeType: "application/json",
        responseSchema: { type: "object" },
      },
    });
    expect(result).toMatchObject({
      json: ROWS,
      connectorId: primary.id,
      model: "gemini-2.5-flash",
    });
  });

  it("uses OpenCode Console's fixed OpenAI-compatible host", async () => {
    const console_ = fakeTransport(() => chatCompletion(ROWS, { model: "deepseek-v4.1-flash" }));
    const { store, gateway } = harness(console_.transport);
    const primary = await connector(store, {
      name: "OpenCode Console",
      provider: "opencode_console",
      model: "deepseek-v4.1-flash",
    });

    const result = await gateway.extract(extractInput(primary.id));

    expect(console_.calls).toHaveLength(1);
    expect(console_.calls[0]?.url).toBe(
      `https://${AI_PROVIDER_HOSTS.opencode_console}/inference/openai/v1/chat/completions`,
    );
    expect(console_.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(result.connectorId).toBe(primary.id);
    expect(result.json).toEqual(ROWS);
  });

  it("sends the bare OpenCode Console model id for bare and opencode-prefixed input", async () => {
    const console_ = fakeTransport(() => chatCompletion(ROWS, { model: "glm-5.3-flash" }));
    const { store, gateway } = harness(console_.transport);
    const bare = await connector(store, {
      name: "OpenCode bare",
      provider: "opencode_console",
      model: "glm-5.3-flash",
    });
    const prefixed = await connector(store, {
      name: "OpenCode prefixed",
      provider: "opencode_console",
      model: "opencode/glm-5.3-flash",
    });

    await gateway.extract(extractInput(bare.id));
    await gateway.extract(extractInput(prefixed.id));

    expect(console_.calls).toHaveLength(2);
    for (const call of console_.calls) {
      expect(call.url).toBe(
        `https://${AI_PROVIDER_HOSTS.opencode_console}/inference/openai/v1/chat/completions`,
      );
      expect(call.headers.authorization).toBe(`Bearer ${KEY}`);
      expect(call.headers["content-type"]).toBe("application/json");
      expect(call.body).toMatchObject({ model: "glm-5.3-flash" });
    }
    // The connector no longer stores a model: each call supplies its selection.
    expect(store.raw().find((row) => row.id === prefixed.id)).not.toHaveProperty("model");
  });

  it("does not strip a leading opencode/ for OpenRouter or OpenAI", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(transport.transport);
    const openrouter = await connector(store, {
      name: "OpenRouter",
      provider: "openrouter",
      model: "openai/gpt-4.1-mini",
    });
    const openai = await connector(store, {
      name: "OpenAI",
      provider: "openai",
      model: "opencode/gpt-5-nano",
    });

    await gateway.extract(extractInput(openrouter.id));
    await gateway.extract(extractInput(openai.id));

    expect(transport.calls[0]?.body).toMatchObject({ model: "openai/gpt-4.1-mini" });
    expect(transport.calls[1]?.body).toMatchObject({ model: "opencode/gpt-5-nano" });
  });

  it("uses Anthropic's Messages API with its fixed host, headers and content blocks", async () => {
    const anthropic = fakeTransport(() => anthropicCompletion(ROWS));
    const { store, usage, gateway } = harness(anthropic.transport);
    const primary = await connector(store, {
      name: "Claude primary",
      provider: "anthropic",
      model: "claude-sonnet-4-5",
    });

    const result = await gateway.extract(extractInput(primary.id));

    expect(anthropic.calls).toHaveLength(1);
    expect(anthropic.calls[0]?.url).toBe(
      `https://${AI_PROVIDER_HOSTS.anthropic}/v1/messages`,
    );
    expect(anthropic.calls[0]?.headers["x-api-key"]).toBe(KEY);
    expect(anthropic.calls[0]?.headers["anthropic-version"]).toBe("2023-06-01");
    expect(anthropic.calls[0]?.headers["content-type"]).toBe("application/json");
    expect(anthropic.calls[0]?.headers.authorization).toBeUndefined();
    expect(anthropic.calls[0]?.body).toMatchObject({
      model: "claude-sonnet-4-5",
      max_tokens: 100,
      system: "Extract bank movements as JSON.",
      messages: [{ role: "user", content: "statement text" }],
    });
    expect(result).toMatchObject({
      json: ROWS,
      connectorId: primary.id,
      model: "claude-sonnet-4-5",
      usage: { inputTokens: 40, outputTokens: 20, costMicros: 60 },
    });
    expect(usage.rows()[0]).toMatchObject({
      connectorId: primary.id,
      inputTokens: 40,
      outputTokens: 20,
      costMicros: 60,
      outcome: "ok",
    });
  });

  it("forwards a PDF attachment to Anthropic as a base64 document block", async () => {
    const anthropic = fakeTransport(() => anthropicCompletion(ROWS));
    const { store, gateway } = harness(anthropic.transport);
    const primary = await connector(store, {
      name: "Claude primary",
      provider: "anthropic",
      model: "claude-sonnet-4-5",
    });
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);

    const result = await gateway.complete({
      moduleKey: "finances",
      operation: "extract_statement",
      selection: { primary: selectionFor(primary.id), fallbacks: [] },
      system: "Extract bank movements as JSON.",
      user: "Read the attached statement.",
      jsonSchema: { type: "object" },
      file: { bytes, mime: "application/pdf", name: "statement.pdf" },
    });

    expect(result.json).toEqual(ROWS);
    expect(anthropic.calls).toHaveLength(1);
    const body = anthropic.calls[0]?.body as {
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(body.messages[0]?.content).toEqual([
      { type: "text", text: "Read the attached statement." },
      {
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: Buffer.from(bytes).toString("base64"),
        },
      },
    ]);
  });

  it("uses OpenRouter's OpenAI-compatible fixed host and payload", async () => {
    const openrouter = fakeTransport(() => chatCompletion(ROWS, { model: "anthropic/claude-sonnet-4.5" }));
    const { store, gateway } = harness(openrouter.transport);
    const primary = await connector(store, {
      name: "OpenRouter primary",
      provider: "openrouter",
      model: "anthropic/claude-sonnet-4.5",
    });

    const result = await gateway.extract(extractInput(primary.id));

    expect(openrouter.calls).toHaveLength(1);
    expect(openrouter.calls[0]?.url).toBe(
      `https://${AI_PROVIDER_HOSTS.openrouter}/api/v1/chat/completions`,
    );
    expect(openrouter.calls[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(openrouter.calls[0]?.headers["content-type"]).toBe("application/json");
    expect(openrouter.calls[0]?.body).toMatchObject({
      model: "anthropic/claude-sonnet-4.5",
      temperature: 0,
      max_completion_tokens: 100,
      messages: [
        { role: "system", content: "Extract bank movements as JSON." },
        { role: "user", content: "statement text" },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "response", strict: true, schema: { type: "object" } },
      },
    });
    expect(result).toMatchObject({
      json: ROWS,
      connectorId: primary.id,
      model: "anthropic/claude-sonnet-4.5",
      usage: { inputTokens: 40, outputTokens: 20, costMicros: 60 },
    });
  });

  it("rejects an unknown provider before any request", () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    expect(() => aiProviderUrl("cohere" as never, "command")).toThrow(/Unknown AI provider/);
    expect(() => createProviderAdapter("cohere" as never, transport.transport)).toThrow(
      /Unknown AI provider/,
    );
    expect(transport.calls).toHaveLength(0);
  });

  it("accepts the spec's complete shape as the same port", async () => {
    const openai = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(openai.transport);
    const primary = await connector(store);

    const result = await gateway.complete({
      moduleKey: "finances",
      operation: "extract_statement",
      selection: { primary: selectionFor(primary.id), fallbacks: [] },
      system: "Extract bank movements as JSON.",
      user: "statement text",
      jsonSchema: { type: "object" },
    });

    expect(result.json).toEqual(ROWS);
    expect(openai.calls).toHaveLength(1);
  });

  it("forwards a PDF attachment to the fixed OpenAI host as a base64 file part", async () => {
    const openai = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(openai.transport);
    const primary = await connector(store);
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);

    const result = await gateway.complete({
      moduleKey: "finances",
      operation: "extract_statement",
      selection: { primary: selectionFor(primary.id), fallbacks: [] },
      system: "Extract bank movements as JSON.",
      user: "Read the attached statement.",
      jsonSchema: { type: "object" },
      file: { bytes, mime: "application/pdf", name: "statement.pdf" },
    });

    expect(result.json).toEqual(ROWS);
    expect(openai.calls).toHaveLength(1);
    expect(openai.calls[0]?.url).toBe(`https://${AI_PROVIDER_HOSTS.openai}/v1/chat/completions`);
    const body = openai.calls[0]?.body as {
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(body.messages[1]?.content).toEqual([
      { type: "text", text: "Read the attached statement." },
      {
        type: "file",
        file: {
          filename: "statement.pdf",
          file_data: `data:application/pdf;base64,${Buffer.from(bytes).toString("base64")}`,
        },
      },
    ]);
  });

  it("forwards a PDF attachment to Gemini as an inlineData part", async () => {
    const gemini = fakeTransport(() => geminiCompletion(ROWS));
    const { store, gateway } = harness(gemini.transport);
    const primary = await connector(store, {
      name: "Gemini primary",
      provider: "gemini",
      model: "gemini-2.5-flash",
    });
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);

    await gateway.complete({
      moduleKey: "finances",
      operation: "extract_statement",
      selection: { primary: selectionFor(primary.id), fallbacks: [] },
      system: "Extract bank movements as JSON.",
      user: "Read the attached statement.",
      jsonSchema: { type: "object" },
      file: { bytes, mime: "application/pdf", name: "statement.pdf" },
    });

    expect(gemini.calls).toHaveLength(1);
    const body = gemini.calls[0]?.body as {
      contents: Array<{ parts: Array<Record<string, unknown>> }>;
    };
    expect(body.contents[0]?.parts).toEqual([
      { text: "Read the attached statement." },
      {
        inlineData: { mimeType: "application/pdf", data: Buffer.from(bytes).toString("base64") },
      },
    ]);
  });

  it("fails closed with ai_invalid_output when the provider answers non-JSON", async () => {
    const openai = fakeTransport(() => chatCompletion("not json at all"));
    const { store, usage, gateway } = harness(openai.transport);
    const primary = await connector(store);

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_unavailable", last_code: "ai_invalid_output" },
    });
    expect(usage.rows().at(-1)).toMatchObject({ outcome: "error", costMicros: 0 });
  });

  it.each([
    ["prose", 'Result: {"ok":true}'],
    ["markdown fence", '```json\n{"ok":true}\n```'],
    ["prose with a fenced object", 'Here you go:\n```\n{"ok":true}\n```\nDone.'],
  ])("extracts a JSON object wrapped in %s", async (_label, content) => {
    const transport = fakeTransport(() => chatCompletion(content));
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store);

    const result = await gateway.extract(extractInput(primary.id));

    expect(result.json).toEqual({ ok: true });
  });

  it("still fails ai_invalid_output for prose with only a non-JSON or truncated brace", async () => {
    const transport = fakeTransport(() => chatCompletion('The answer is {"ok": true'));
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store);

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_unavailable", last_code: "ai_invalid_output" },
    });
  });

  it("joins array content text parts and ignores a separate reasoning field", async () => {
    const transport = fakeTransport(() =>
      chatMessage({
        content: [{ type: "text", text: '{"ok":' }, { type: "text", text: "true}" }],
        reasoning_content: 'not the answer: {"ok":false}',
      }),
    );
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store);

    const result = await gateway.extract(extractInput(primary.id));

    expect(result.json).toEqual({ ok: true });
  });
});

describe("AI gateway per-call model selection", () => {
  it("uses the model, prices and budgets supplied by the call, not the connector", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS, { model: "selected-model" }));
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store, { monthlyCapMicros: 5000 });

    const result = await gateway.extract({
      ...extractInput(primary.id),
      selection: {
        primary: selectionFor(primary.id, {
          model: "selected-model",
          inputPriceMicrosPerMtok: 3_000_000,
          outputPriceMicrosPerMtok: 15_000_000,
          maxInputTokens: 1000,
          maxOutputTokens: 100,
        }),
        fallbacks: [],
      },
    });

    expect(transport.calls).toHaveLength(1);
    expect(transport.calls[0]?.body).toMatchObject({
      model: "selected-model",
      max_completion_tokens: 100,
    });
    expect(result).toMatchObject({
      connectorId: primary.id,
      model: "selected-model",
      usage: { inputTokens: 40, outputTokens: 20, costMicros: 420 },
    });
    expect(usage.rows()[0]).toMatchObject({
      connectorId: primary.id,
      model: "selected-model",
      estimatedMicros: 4500,
      costMicros: 420,
      outcome: "ok",
    });

    // A second call on the same connector may choose another model and prices.
    await gateway.extract({
      ...extractInput(primary.id),
      selection: {
        primary: selectionFor(primary.id, {
          model: "another-model",
          inputPriceMicrosPerMtok: 1_000_000,
          outputPriceMicrosPerMtok: 1_000_000,
          maxInputTokens: 1000,
          maxOutputTokens: 100,
        }),
        fallbacks: [],
      },
    });
    expect(transport.calls[1]?.body).toMatchObject({ model: "another-model" });
    expect(usage.rows()[1]).toMatchObject({ model: "another-model", costMicros: 60 });
  });

  it("uses each fallback selection's connector and model in order", async () => {
    const transport = fakeTransport((call) => {
      if (call.url.includes("api.openai.com")) {
        return jsonResponse(402, { error: { message: "Insufficient balance" } });
      }
      return chatCompletion(ROWS, { model: "fallback-model" });
    });
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const fallback = await connector(store, {
      name: "OpenCode fallback",
      provider: "opencode_console",
    });

    const result = await gateway.extract({
      ...extractInput(primary.id),
      selection: {
        primary: selectionFor(primary.id, { model: "primary-model" }),
        fallbacks: [selectionFor(fallback.id, { model: "opencode/fallback-model" })],
      },
    });

    expect(transport.calls).toHaveLength(2);
    expect(transport.calls[0]?.body).toMatchObject({ model: "primary-model" });
    expect(transport.calls[1]?.body).toMatchObject({ model: "fallback-model" });
    expect(result).toMatchObject({
      connectorId: fallback.id,
      model: "opencode/fallback-model",
    });
    expect(usage.rows()[1]).toMatchObject({
      connectorId: fallback.id,
      model: "opencode/fallback-model",
      outcome: "ok",
    });
  });
});

describe("AI gateway fallback and status", () => {
  it("falls back to the second connector on a 402 and reports which one answered", async () => {
    const transport = fakeTransport((call) => {
      if (call.url.includes("api.openai.com")) {
        return jsonResponse(402, { error: { message: "Insufficient balance", type: "billing_error" } });
      }
      return jsonResponse(200, {
        model: "gemini-2.5-flash",
        choices: [{ message: { content: JSON.stringify(ROWS) } }],
        usage: { prompt_tokens: 40, completion_tokens: 20 },
      });
    });
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const fallback = await connector(store, {
      name: "OpenCode fallback",
      provider: "opencode_console",
      model: "deepseek-v4.1-flash",
    });

    const result = await gateway.extract(extractInput(primary.id, [fallback.id]));

    expect(transport.calls).toHaveLength(2);
    expect(result.connectorId).toBe(fallback.id);
    expect(result.model).toBe("deepseek-v4.1-flash");
    expect(result.json).toEqual(ROWS);

    const rawPrimary = store.raw().find((row) => row.id === primary.id);
    expect(rawPrimary?.status).toBe("no_balance");
    expect(rawPrimary?.statusChangedAt).toBe(NOW.toISOString());
    expect(store.raw().find((row) => row.id === fallback.id)?.status).toBe("active");

    expect(usage.rows()).toHaveLength(2);
    expect(usage.rows()[0]).toMatchObject({
      connectorId: primary.id,
      outcome: "quota",
      costMicros: 0,
      estimatedMicros: 1100,
    });
    expect(usage.rows()[1]).toMatchObject({
      connectorId: fallback.id,
      outcome: "ok",
      costMicros: 60,
    });
  });

  it("does not repeat a request that already produced rows", async () => {
    const openai = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(openai.transport);
    const primary = await connector(store);
    const fallback = await connector(store, { name: "Fallback", model: "gpt-5.1" });

    await gateway.extract(extractInput(primary.id, [fallback.id]));

    expect(openai.calls).toHaveLength(1);
  });

  it("skips a connector already marked no_balance or error", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS, { model: "second-model" }));
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const fallback = await connector(store, { name: "Fallback", model: "second-model" });
    await store.setStatus(primary.id, "no_balance", NOW.toISOString());

    const result = await gateway.extract(extractInput(primary.id, [fallback.id]));

    expect(transport.calls).toHaveLength(1);
    expect(result.connectorId).toBe(fallback.id);
  });

  it("marks a 401 connector as error and falls through", async () => {
    const transport = fakeTransport((call) => {
      if (call.url.includes("api.openai.com")) {
        return jsonResponse(401, { error: { message: "Invalid API key" } });
      }
      return chatCompletion(ROWS, { model: "second-model" });
    });
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const fallback = await connector(store, {
      name: "Fallback",
      provider: "opencode_console",
      model: "second-model",
    });

    const result = await gateway.extract(extractInput(primary.id, [fallback.id]));

    expect(result.connectorId).toBe(fallback.id);
    expect(store.raw().find((row) => row.id === primary.id)).toMatchObject({
      status: "error",
      statusChangedAt: NOW.toISOString(),
    });
    expect(usage.rows()[0]).toMatchObject({ outcome: "error", costMicros: 0 });
  });

  it("marks a temporary 429 as error with the date and does not retry", async () => {
    const transport = fakeTransport(() =>
      jsonResponse(429, { error: { message: "Rate limit reached, try again later" } }),
    );
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_unavailable", last_code: "rate_limited" },
    });

    expect(transport.calls).toHaveLength(1);
    expect(store.raw()[0]).toMatchObject({
      status: "error",
      statusChangedAt: NOW.toISOString(),
    });
    expect(usage.rows().at(-1)).toMatchObject({ outcome: "rate_limited", costMicros: 0 });
  });

  it("marks a quota-shaped 429 as no_balance with the date", async () => {
    const transport = fakeTransport(() =>
      jsonResponse(429, { error: { message: "You exceeded your current quota", code: "insufficient_quota" } }),
    );
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      details: { reason: "ai_unavailable", last_code: "quota_exhausted" },
    });

    expect(store.raw()[0]).toMatchObject({
      status: "no_balance",
      statusChangedAt: NOW.toISOString(),
    });
    expect(usage.rows().at(-1)).toMatchObject({ outcome: "quota" });
  });

  it.each([
    ["anthropic", 401, { error: { message: "invalid x-api-key" } }, "unauthorized", "error"],
    ["anthropic", 402, { error: { message: "credit balance is too low" } }, "quota_exhausted", "no_balance"],
    ["anthropic", 429, { error: { message: "rate limited" } }, "rate_limited", "error"],
    ["openrouter", 403, { error: { message: "forbidden" } }, "forbidden", "error"],
    ["openrouter", 429, { error: { message: "insufficient credits" } }, "quota_exhausted", "no_balance"],
  ] as const)(
    "maps %s HTTP %i through the shared provider failure classification",
    async (provider, status, body, lastCode, connectorStatus) => {
      const transport = fakeTransport(() => jsonResponse(status, body));
      const { store, usage, gateway } = harness(transport.transport);
      const primary = await connector(store, {
        name: `${provider} primary`,
        provider,
        model: provider === "anthropic" ? "claude-sonnet-4-5" : "anthropic/claude-sonnet-4.5",
      });

      await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
        code: "conflict",
        details: { reason: "ai_unavailable", last_code: lastCode },
      });

      expect(transport.calls).toHaveLength(1);
      expect(store.raw()[0]).toMatchObject({
        status: connectorStatus,
        statusChangedAt: NOW.toISOString(),
      });
      expect(usage.rows().at(-1)).toMatchObject({
        outcome: connectorStatus === "no_balance" ? "quota" : lastCode === "rate_limited" ? "rate_limited" : "error",
        costMicros: 0,
      });
    },
  );

  it("surfaces ai_unavailable with the last code when every connector fails", async () => {
    const transport = fakeTransport(() => jsonResponse(500, { error: { message: "upstream exploded" } }));
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const fallback = await connector(store, { name: "Fallback", model: "gpt-5.1" });

    await expect(gateway.extract(extractInput(primary.id, [fallback.id]))).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_unavailable", last_code: "http_500" },
    });
    expect(transport.calls).toHaveLength(2);
  });
});

describe("AI gateway cap before calling", () => {
  it("refuses a call whose maximum does not fit the cap and makes no request", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store, { monthlyCapMicros: 100 });

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      code: "conflict",
      details: { reason: "ai_cap_exceeded", estimated_micros: 1100 },
    });

    expect(transport.calls).toHaveLength(0);
    expect(usage.rows()).toHaveLength(1);
    expect(usage.rows()[0]).toMatchObject({
      outcome: "cap_blocked",
      estimatedMicros: 1100,
      costMicros: 0,
    });
  });

  it("refuses a zero cap before any request", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store, { monthlyCapMicros: 0 });

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      details: { reason: "ai_cap_exceeded" },
    });
    expect(transport.calls).toHaveLength(0);
  });

  it("consumes the real cost after the call, releasing the reserved difference", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS, { prompt: 10, completion: 5 }));
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store, { monthlyCapMicros: 1150 });

    await gateway.extract(extractInput(primary.id));

    expect(usage.rows()[0]).toMatchObject({
      estimatedMicros: 1100,
      costMicros: 15,
      outcome: "ok",
    });
    expect(usage.rows()[0]?.costMicros).toBeLessThan(usage.rows()[0]?.estimatedMicros ?? 0);

    // The second call only fits because the cheap real cost released the
    // 1,085 micros difference between the reservation and what was consumed.
    await gateway.extract(extractInput(primary.id));
    expect(transport.calls).toHaveLength(2);
  });
});

describe("AI gateway key handling", () => {
  it("fails closed when the key cannot be decrypted: no request, unreadable status, no key leak", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(transport.transport, {
      encryption: createSettingsEncryption(OTHER_MASTER),
    });
    const primary = await connector(store);

    let caught: unknown;
    try {
      await gateway.extract(extractInput(primary.id));
    } catch (error) {
      caught = error;
    }

    expect(transport.calls).toHaveLength(0);
    expect(store.raw()[0]?.keyStatus).toBe("unreadable");
    expect(caught).toMatchObject({
      code: "conflict",
      details: { reason: "ai_key_unavailable" },
    });
    expect(JSON.stringify(caught)).not.toContain(KEY);
  });

  it("fails closed when the master key is absent", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(transport.transport, { encryption: null });
    const primary = await connector(store);

    await expect(gateway.extract(extractInput(primary.id))).rejects.toMatchObject({
      details: { reason: "ai_key_unavailable" },
    });
    expect(transport.calls).toHaveLength(0);
    expect(store.raw()[0]?.keyStatus).toBe("unreadable");
  });

  it("skips an unreadable primary and uses the fallback", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS, { model: "second-model" }));
    const { store, gateway } = harness(transport.transport);
    const broken = await createAiConnector(
      { store, encryption: createSettingsEncryption(OTHER_MASTER), now: () => NOW },
      {
        name: "Unreadable primary",
        provider: "openai",
        apiKey: KEY,
      },
    );
    CONNECTOR_MODELS.set(broken.view.id, "gpt-5");
    const fallback = await connector(store, {
      name: "Fallback",
      provider: "opencode_console",
      model: "second-model",
    });

    const result = await gateway.extract(extractInput(broken.view.id, [fallback.id]));

    expect(transport.calls).toHaveLength(1);
    expect(result.connectorId).toBe(fallback.id);
    expect(store.raw().find((row) => row.id === broken.view.id)?.keyStatus).toBe("unreadable");
  });
});

describe("POST /settings/ai/connectors/{id}/test wired to the gateway", () => {
  const ADMIN: Caller = { kind: "session", userId: "admin-1", role: "admin" };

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

  function request(payload?: unknown): Request {
    return new Request("http://local/api/v1/settings/ai/connectors/any/test", {
      method: "POST",
      headers: payload === undefined ? {} : { "content-type": "application/json" },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
  }

  async function routeHarness(transport: AiTransport) {
    const store = createInMemoryAiConnectorStore({ now: () => NOW });
    const usage = createInMemoryAiUsageStore();
    const actions = createInMemoryAdminActionStore();
    const connectors: AiConnectorDeps = {
      store,
      encryption: createSettingsEncryption(MASTER),
      now: () => NOW,
    };
    const gateway = createAiGateway({ connectors, usage, now: () => NOW, transport });
    const deps: AiConnectorRouteDeps = {
      door: { rateLimitStorage: counting(), logger: () => {} } satisfies DoorDeps,
      auth: async () => ADMIN,
      connectors,
      actions,
      probe: gateway.probe,
      usageReport: createInMemoryAiUsageReportReader(usage, store),
    };
    return { store, usage, actions, deps };
  }

  it("returns a real ok probe with latency and the provider default probe model", async () => {
    const transport = fakeTransport(() => chatCompletion({ ok: true }, { model: "gpt-5" }));
    const { store, actions, deps } = await routeHarness(transport.transport);
    const created = await connector(store);

    const response = await testAiConnectorRoute(deps)(request(), created.id);
    const body = (await response.json()) as {
      connector: { lastTestOk: boolean | null; lastTestError: string | null };
      test: { ok: boolean; error: string | null; latencyMs?: number };
    };

    expect(response.status).toBe(200);
    expect(body.test).toMatchObject({ ok: true, error: null });
    expect(body.test).not.toHaveProperty("model");
    expect(typeof body.test.latencyMs).toBe("number");
    expect(transport.calls[0]?.body).toMatchObject({ model: "gpt-5-nano" });
    expect(body.test.error).not.toBe("probe_unavailable");
    expect(body.connector.lastTestOk).toBe(true);
    expect(transport.calls).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect(actions.rows().at(-1)).toMatchObject({ action: "ai_connector.test", outcome: "succeeded" });
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
    ["null", null],
    ["empty array", [] as unknown[]],
  ] as const)(
    "gives the probe a reasoning-friendly budget and fails ai_invalid_output when content is %s even with reasoning_content",
    async (_label, content) => {
      const transport = fakeTransport(() =>
        chatMessage(
          {
            content,
            reasoning_content: 'I should answer with {"ok":true}',
          },
          { model: "glm-5.3-flash" },
        ),
      );
      const { store, actions, deps } = await routeHarness(transport.transport);
      const created = await connector(store, {
        name: "OpenCode Console",
        provider: "opencode_console",
        model: "glm-5.3-flash",
      });

      const response = await testAiConnectorRoute(deps)(request(), created.id);
      const body = (await response.json()) as {
        connector: { lastTestOk: boolean | null; lastTestError: string | null };
        test: { ok: boolean; error: string | null };
      };

      expect(response.status).toBe(200);
      expect(transport.calls).toHaveLength(1);
      const callBody = transport.calls[0]?.body as Record<string, unknown>;
      expect(callBody.model).toBe("glm-5.3-flash");
      expect(callBody.max_tokens).toBeGreaterThan(32);
      expect(callBody).not.toHaveProperty("max_completion_tokens");
      expect(body.test).toMatchObject({
        ok: false,
        error: "ai_invalid_output",
      });
      expect(body.test).not.toHaveProperty("model");
      expect(body.connector.lastTestOk).toBe(false);
      expect(body.connector.lastTestError).toBe("ai_invalid_output");
      expect(actions.rows().at(-1)).toMatchObject({ action: "ai_connector.test", outcome: "failed" });
    },
  );

  it("uses a fixed probe output budget independent of any connector field", async () => {
    const transport = fakeTransport(() => chatCompletion({ ok: true }, { model: "gpt-5-nano" }));
    const { store, deps } = await routeHarness(transport.transport);
    const created = await connector(store);

    const response = await testAiConnectorRoute(deps)(request(), created.id);

    expect(response.status).toBe(200);
    expect(transport.calls[0]?.body).toMatchObject({ max_completion_tokens: 512 });
  });

  it("returns an honest failed probe with a short reason and model", async () => {
    const transport = fakeTransport(() =>
      jsonResponse(401, { error: { message: "Incorrect API key provided sk-live-secret" } }),
    );
    const { store, actions, deps } = await routeHarness(transport.transport);
    const created = await connector(store);

    const response = await testAiConnectorRoute(deps)(request(), created.id);
    const body = (await response.json()) as {
      connector: { lastTestOk: boolean | null; lastTestError: string | null };
      test: { ok: boolean; error: string | null; latencyMs?: number };
    };

    expect(response.status).toBe(200);
    expect(body.test).toMatchObject({ ok: false, error: "unauthorized" });
    expect(body.test).not.toHaveProperty("model");
    expect(transport.calls[0]?.body).toMatchObject({ model: "gpt-5-nano" });
    expect(typeof body.test.latencyMs).toBe("number");
    expect(body.connector.lastTestOk).toBe(false);
    expect(body.connector.lastTestError).toBe("unauthorized");
    expect(JSON.stringify(body)).not.toContain("sk-live-secret");
    expect(actions.rows().at(-1)).toMatchObject({ action: "ai_connector.test", outcome: "failed" });
  });

  it("keeps the probe honest when the key cannot be decrypted", async () => {
    const transport = fakeTransport(() => chatCompletion({ ok: true }));
    const store = createInMemoryAiConnectorStore({ now: () => NOW });
    const created = await connector(store);
    const connectors: AiConnectorDeps = {
      store,
      encryption: createSettingsEncryption(OTHER_MASTER),
      now: () => NOW,
    };
    const usage = createInMemoryAiUsageStore();
    const gateway = createAiGateway({
      connectors,
      usage,
      now: () => NOW,
      transport: transport.transport,
    });
    const actions = createInMemoryAdminActionStore();
    const deps: AiConnectorRouteDeps = {
      door: { rateLimitStorage: counting(), logger: () => {} } satisfies DoorDeps,
      auth: async () => ADMIN,
      connectors,
      actions,
      probe: gateway.probe,
      usageReport: createInMemoryAiUsageReportReader(usage, store),
    };

    const response = await testAiConnectorRoute(deps)(request(), created.id);

    expect(response.status).toBe(409);
    expect(transport.calls).toHaveLength(0);
    expect(actions.rows().at(-1)).toMatchObject({ action: "ai_connector.test", outcome: "failed" });
  });
});

describe("AI gateway input bound", () => {
  it("rejects tabular text above maxInputTokens before transport and writes no usage", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const input = extractInput(primary.id);
    input.document.user = "A".repeat(5000);

    await expect(gateway.extract(input)).rejects.toMatchObject({
      code: "validation_failed",
      details: {
        reason: "statement_too_large_for_connector",
        estimated_input_tokens: 1258,
        max_input_tokens: 1000,
      },
    });
    expect(transport.calls).toHaveLength(0);
    expect(usage.rows()).toHaveLength(0);
  });

  it("rejects PDF bytes above maxInputTokens before transport", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, usage, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const selection = {
      primary: selectionFor(primary.id),
      fallbacks: [],
    };

    await expect(
      gateway.complete({
        moduleKey: "finances",
        operation: "extract_statement",
        selection,
        system: "s",
        user: "u",
        jsonSchema: { type: "object" },
        file: {
          bytes: new Uint8Array(4500),
          mime: "application/pdf",
          name: "big.pdf",
        },
      }),
    ).rejects.toMatchObject({
      code: "validation_failed",
      details: { reason: "statement_too_large_for_connector" },
    });
    expect(transport.calls).toHaveLength(0);
    expect(usage.rows()).toHaveLength(0);
  });

  it("skips a primary with a small input budget and uses a fallback that fits", async () => {
    const transport = fakeTransport(() => chatCompletion(ROWS));
    const { store, gateway } = harness(transport.transport);
    const primary = await connector(store);
    const fallback = await connector(store, { name: "Fallback", model: "gpt-5.1" });
    const input = extractInput(primary.id);
    input.selection = {
      primary: selectionFor(primary.id),
      fallbacks: [selectionFor(fallback.id, { maxInputTokens: 5000 })],
    };
    input.document.user = "A".repeat(5000);

    const result = await gateway.extract(input);
    expect(result.connectorId).toBe(fallback.id);
    expect(transport.calls).toHaveLength(1);
  });
});

describe("AI gateway concurrent cap", () => {
  it("allows only one concurrent provider call and keeps spend within the cap", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const transport: AiTransport = async () => {
      calls += 1;
      await gate;
      return chatCompletion(ROWS, { prompt: 10, completion: 5 });
    };
    const { store, usage, gateway } = harness(transport);
    const primary = await connector(store, { monthlyCapMicros: 1500 });
    // Each reservation is 1000*1 + 100*1 = 1100 micros; cap 1500 fits one only.
    const settled = Promise.allSettled([
      gateway.extract(extractInput(primary.id)),
      gateway.extract(extractInput(primary.id)),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 25));
    release();
    const results = await settled;

    expect(calls).toBe(1);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected?.reason).toMatchObject({
      code: "conflict",
      details: { reason: "ai_cap_exceeded" },
    });
    const monthStart = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), 1));
    await expect(usage.monthSpendMicros(primary.id, monthStart)).resolves.toBeLessThanOrEqual(1500);
    expect(usage.rows().filter((row) => row.outcome === "ok")).toHaveLength(1);
    expect(usage.rows().filter((row) => row.outcome === "cap_blocked")).toHaveLength(1);
  });
});
