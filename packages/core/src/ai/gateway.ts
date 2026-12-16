/**
 * The Core's AI gateway: one provider-agnostic extraction port that owns
 * provider transports, ordered fallback, deletion of balance-less connectors
 * and the monthly cap (§8.1, §8.5).
 *
 * - Every provider has a fixed host in `AI_PROVIDER_HOSTS`; there is no
 *   configurable base URL, so a connector can never point the key or the
 *   statement at another host.
 * - A call reserves the connector maximum against `ai_usage` before leaving;
 *   over the cap there is no network request. After the call the real cost is
 *   consumed, releasing the difference between the bound and what was spent.
 * - 401/403 mark `error`, 402 or a quota-shaped answer mark `no_balance` with
 *   `status_changed_at`, and 429 marks `no_balance` only when the provider says
 *   it is quota, otherwise `error`. There are no retry loops: each connector
 *   is tried once and an answer with rows is returned immediately.
 * - A key that does not decrypt fails closed: the connector becomes
 *   `key_status = 'unreadable'`, no request is sent and the key never appears
 *   in an error.
 */

import { DomainError } from "../errors";
import {
  readAiConnectorKey,
  type AiConnectorDeps,
  type AiConnectorStatus,
  type AiConnectorTestResult,
  type AiConnectorView,
  type AiProvider as AiProviderName,
} from "./connectors";
import {
  aiUsageCallCostMicros,
  consumeAiUsage,
  reserveAiUsage,
  type AiUsageDeps,
  type AiUsageOutcome,
  type AiUsageStore,
} from "./usage";
import { AI_PROVIDER_PROBE_MODELS, type AiTransport } from "./models";

export type { AiTransport } from "./models";

/** The only hosts the gateway can ever reach; no connector supplies one. */
export const AI_PROVIDER_HOSTS: Readonly<Record<AiProviderName, string>> = {
  openai: "api.openai.com",
  gemini: "generativelanguage.googleapis.com",
  opencode_console: "opencode.ai",
  anthropic: "api.anthropic.com",
  openrouter: "openrouter.ai",
};

export function aiProviderUrl(provider: AiProviderName, model: string): string {
  switch (provider) {
    case "openai":
      return `https://${AI_PROVIDER_HOSTS.openai}/v1/chat/completions`;
    case "gemini":
      return `https://${AI_PROVIDER_HOSTS.gemini}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    case "opencode_console":
      return `https://${AI_PROVIDER_HOSTS.opencode_console}/inference/openai/v1/chat/completions`;
    case "anthropic":
      return `https://${AI_PROVIDER_HOSTS.anthropic}/v1/messages`;
    case "openrouter":
      return `https://${AI_PROVIDER_HOSTS.openrouter}/api/v1/chat/completions`;
    default: {
      const exhausted: never = provider;
      throw new DomainError("validation_failed", `Unknown AI provider: ${String(exhausted)}`);
    }
  }
}

export interface AiProviderFile {
  bytes: Uint8Array;
  mime: "application/pdf";
  name: string;
}

export interface AiProviderDocument {
  system: string;
  user: string;
  /** Optional document the model reads directly (PDF vision path). */
  file?: AiProviderFile | null;
}

/**
 * Conservative pre-call input estimate (4 UTF-8 bytes per token for text and
 * PDF bytes). The selection's `maxInputTokens` is the hard admission bound;
 * the same value backs the monthly cost reservation.
 */
export function estimateDocumentInputTokens(document: AiProviderDocument): number {
  const textBytes =
    Buffer.byteLength(document.system, "utf8") + Buffer.byteLength(document.user, "utf8");
  const fileBytes = document.file ? document.file.bytes.length : 0;
  return Math.ceil(textBytes / 4) + Math.ceil(fileBytes / 4);
}

export interface AiProviderExtractInput {
  connector: AiConnectorView;
  apiKey: string;
  document: AiProviderDocument;
  schema: unknown;
  /** Chosen per call by the module's AI selection, never by the connector. */
  model: string;
  maxOutputTokens: number;
}

export interface AiProviderExtractResult {
  json: unknown;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** One provider-agnostic interface: all adapters share its input and output contract. */
export interface AiProviderAdapter {
  readonly provider: AiProviderName;
  extract(input: AiProviderExtractInput): Promise<AiProviderExtractResult>;
}

export type AiProviderFailureKind = "auth" | "quota" | "rate_limited" | "error";

/** A bounded provider failure: a short code, never the provider body. */
export class AiProviderFailure extends Error {
  readonly kind: AiProviderFailureKind;
  readonly code: string;
  readonly httpStatus: number | undefined;

  constructor(failure: { kind: AiProviderFailureKind; code: string; httpStatus?: number }) {
    super(failure.code);
    this.name = "AiProviderFailure";
    this.kind = failure.kind;
    this.code = failure.code;
    this.httpStatus = failure.httpStatus;
  }
}

const QUOTA_SHAPED =
  /insufficient[_ -]?quota|insufficient[_ -]?(credit|credits|balance|funds)|quota[_ -]?(exceeded|exhausted|reached)|exceeded.*quota|credit balance is too low|out of credits|no balance|payment required|billing[_ -]?hard[_ -]?limit|余额/i;

export function isQuotaShaped(text: string): boolean {
  return QUOTA_SHAPED.test(text);
}

export function classifyProviderFailure(status: number, bodyText = ""): AiProviderFailure {
  const quota = isQuotaShaped(bodyText);
  if (status === 402 || quota) {
    return new AiProviderFailure({ kind: "quota", code: "quota_exhausted", httpStatus: status });
  }
  if (status === 401) {
    return new AiProviderFailure({ kind: "auth", code: "unauthorized", httpStatus: status });
  }
  if (status === 403) {
    return new AiProviderFailure({ kind: "auth", code: "forbidden", httpStatus: status });
  }
  if (status === 429) {
    return new AiProviderFailure({ kind: "rate_limited", code: "rate_limited", httpStatus: status });
  }
  return new AiProviderFailure({ kind: "error", code: `http_${status}`, httpStatus: status });
}

async function callProvider(
  transport: AiTransport,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await transport(url, init);
  } catch {
    throw new AiProviderFailure({ kind: "error", code: "network_error" });
  }
}

async function failFromResponse(response: Response): Promise<AiProviderFailure> {
  let text = "";
  try {
    text = (await response.text()).slice(0, 4000);
  } catch {
    text = "";
  }
  return classifyProviderFailure(response.status, text);
}

/**
 * Returns the first balanced `{...}` starting at `start`, honoring JSON string
 * escapes so braces inside a string do not end the object early.
 */
function balancedJsonObjectAt(text: string, start: number): string | null {
  if (text[start] !== "{") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
      if (depth < 0) return null;
    }
  }
  return null;
}

function parseModelJson(text: string): unknown {
  let trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
    if (match) trimmed = match[1]?.trim() ?? trimmed;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed !== null && typeof parsed === "object") return parsed;
  } catch {
    // Fall through to extracting the first balanced JSON object from prose.
  }
  for (let start = trimmed.indexOf("{"); start !== -1; start = trimmed.indexOf("{", start + 1)) {
    const candidate = balancedJsonObjectAt(trimmed, start);
    if (candidate === null) continue;
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      // Keep scanning in case prose contained a literal brace before the answer.
    }
  }
  throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });
}

function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

function chatContentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) {
        const text = (part as { text?: unknown }).text;
        return typeof text === "string" ? text : "";
      }
      return "";
    })
    .join("");
}

function chatJsonSchema(schema: unknown) {
  return {
    type: "json_schema" as const,
    json_schema: {
      name: "response",
      strict: true,
      schema,
    },
  };
}

function dataUrl(file: AiProviderFile): string {
  return `data:${file.mime};base64,${Buffer.from(file.bytes).toString("base64")}`;
}

function chatUserContent(document: AiProviderDocument): string | Array<Record<string, unknown>> {
  if (!document.file) return document.user;
  return [
    { type: "text", text: document.user },
    {
      type: "file",
      file: { filename: document.file.name, file_data: dataUrl(document.file) },
    },
  ];
}

function geminiUserParts(document: AiProviderDocument): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [{ text: document.user }];
  if (document.file) {
    parts.push({
      inlineData: {
        mimeType: document.file.mime,
        data: Buffer.from(document.file.bytes).toString("base64"),
      },
    });
  }
  return parts;
}

/**
 * OpenCode Console's inference API expects the bare Console model id. The
 * `opencode/<id>` form is only the TUI config syntax, so strip that prefix for
 * this provider and leave every other provider's model untouched.
 */
function requestModel(provider: AiProviderName, model: string): string {
  if (provider !== "opencode_console") return model;
  const trimmed = model.trim();
  return trimmed.startsWith("opencode/") ? trimmed.slice("opencode/".length) : trimmed;
}

async function extractChatCompletion(
  input: AiProviderExtractInput,
  transport: AiTransport,
  url: string,
  options: { tokenField: "max_completion_tokens" | "max_tokens"; model?: string },
): Promise<AiProviderExtractResult> {
  const { apiKey, document, schema, maxOutputTokens } = input;
  const body = {
    model: options.model ?? input.model,
    messages: [
      { role: "system", content: document.system },
      { role: "user", content: chatUserContent(document) },
    ],
    temperature: 0,
    [options.tokenField]: maxOutputTokens,
    response_format: chatJsonSchema(schema),
  };

  const response = await callProvider(transport, url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failFromResponse(response);

  let data: {
    choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });
  }
  const choice = data.choices?.[0];
  // Reasoning-capable models can return reasoning in a separate field; it is
  // never the answer. Only assistant content (or legacy completion text) counts.
  const text =
    chatContentText(choice?.message?.content) ||
    (typeof choice?.text === "string" ? choice.text : "");
  if (text.trim() === "") throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });

  return {
    json: parseModelJson(text),
    model: input.model,
    inputTokens: tokenCount(data.usage?.prompt_tokens),
    outputTokens: tokenCount(data.usage?.completion_tokens),
  };
}

function anthropicUserContent(document: AiProviderDocument): string | Array<Record<string, unknown>> {
  if (!document.file) return document.user;
  return [
    { type: "text", text: document.user },
    {
      type: "document",
      source: {
        type: "base64",
        media_type: document.file.mime,
        data: Buffer.from(document.file.bytes).toString("base64"),
      },
    },
  ];
}

async function extractAnthropic(
  input: AiProviderExtractInput,
  transport: AiTransport,
  url: string,
): Promise<AiProviderExtractResult> {
  const { apiKey, document, maxOutputTokens } = input;
  const body = {
    model: input.model,
    max_tokens: maxOutputTokens,
    ...(document.system !== "" ? { system: document.system } : {}),
    messages: [{ role: "user", content: anthropicUserContent(document) }],
  };

  const response = await callProvider(transport, url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failFromResponse(response);

  let data: {
    content?: Array<{ type?: unknown; text?: unknown }>;
    usage?: { input_tokens?: unknown; output_tokens?: unknown };
  };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });
  }
  const text = (data.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => (typeof block.text === "string" ? block.text : ""))
    .join("");
  if (text === "") throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });

  return {
    json: parseModelJson(text),
    model: input.model,
    inputTokens: tokenCount(data.usage?.input_tokens),
    outputTokens: tokenCount(data.usage?.output_tokens),
  };
}

async function extractGemini(
  input: AiProviderExtractInput,
  transport: AiTransport,
  url: string,
): Promise<AiProviderExtractResult> {
  const { apiKey, document, schema, maxOutputTokens } = input;
  const body = {
    systemInstruction: { parts: [{ text: document.system }] },
    contents: [{ role: "user", parts: geminiUserParts(document) }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens,
      responseMimeType: "application/json",
      responseSchema: schema,
    },
  };

  const response = await callProvider(transport, url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failFromResponse(response);

  let data: {
    candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
    usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown };
  };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });
  }
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("");
  if (text === "") throw new AiProviderFailure({ kind: "error", code: "ai_invalid_output" });

  return {
    json: parseModelJson(text),
    model: input.model,
    inputTokens: tokenCount(data.usageMetadata?.promptTokenCount),
    outputTokens: tokenCount(data.usageMetadata?.candidatesTokenCount),
  };
}

/** Builds the adapter for one provider; every adapter keeps the same contract. */
export function createProviderAdapter(
  provider: AiProviderName,
  transport: AiTransport,
): AiProviderAdapter {
  switch (provider) {
    case "openai":
      return {
        provider,
        extract: (input) =>
          extractChatCompletion(input, transport, aiProviderUrl(provider, input.model), {
            tokenField: "max_completion_tokens",
          }),
      };
    case "opencode_console":
      return {
        provider,
        extract: (input) => {
          const model = requestModel(provider, input.model);
          return extractChatCompletion(input, transport, aiProviderUrl(provider, model), {
            tokenField: "max_tokens",
            model,
          });
        },
      };
    case "gemini":
      return {
        provider,
        extract: (input) =>
          extractGemini(input, transport, aiProviderUrl(provider, input.model)),
      };
    case "anthropic":
      return {
        provider,
        extract: (input) =>
          extractAnthropic(input, transport, aiProviderUrl(provider, input.model)),
      };
    case "openrouter":
      return {
        provider,
        extract: (input) =>
          extractChatCompletion(input, transport, aiProviderUrl(provider, input.model), {
            tokenField: "max_completion_tokens",
          }),
      };
    default: {
      const exhausted: never = provider;
      throw new DomainError("validation_failed", `Unknown AI provider: ${String(exhausted)}`);
    }
  }
}

export interface ExtractionCompletion {
  json: unknown;
  connectorId: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number; costMicros: number };
}

/**
 * The per-call model selection a module stores in its settings: which
 * connector credential to use, which model, its prices and token budgets. The
 * connector itself no longer carries a model or prices.
 */
export interface AiModelSelection {
  connectorId: string;
  model: string;
  inputPriceMicrosPerMtok: number;
  outputPriceMicrosPerMtok: number;
  maxInputTokens: number;
  maxOutputTokens: number;
}

export interface AiSelection {
  primary: AiModelSelection;
  fallbacks: AiModelSelection[];
}

export interface AiExtractRequest {
  moduleKey: string;
  operation: string;
  selection: AiSelection;
  document: AiProviderDocument;
  schema: unknown;
}

export interface AiCompleteRequest {
  moduleKey: string;
  operation: string;
  selection: AiSelection;
  system: string;
  user: string;
  jsonSchema: unknown;
  /** PDF the model reads directly; the bytes are never stored. */
  file?: AiProviderFile | null;
}

export interface AiGateway {
  /** Provider-agnostic extraction with ordered fallback and cap reservation. */
  extract(input: AiExtractRequest): Promise<ExtractionCompletion>;
  /** The spec §8.1 `complete` shape; same port as `extract`. */
  complete(input: AiCompleteRequest): Promise<ExtractionCompletion>;
  /** Minimal provider call for the admin "Probar" button. */
  probe(input: { connector: AiConnectorView; apiKey: string }): Promise<AiConnectorTestResult>;
}

export interface AiGatewayDeps {
  connectors: AiConnectorDeps;
  usage: AiUsageStore;
  now?: () => Date;
  /** Injected in tests; defaults to the runtime's fetch. */
  transport?: AiTransport;
}

const PROBE_DOCUMENT: AiProviderDocument = {
  system: "Reply with a JSON object {\"ok\":true}.",
  user: "ping",
};

const PROBE_SCHEMA = {
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
};

/**
 * Output budget for the admin probe. Reasoning-capable models (for example
 * `glm-5.3-flash` on OpenCode Console) can spend a tiny cap entirely on hidden
 * reasoning and answer HTTP 200 with empty `content`; 512 leaves room for the
 * tiny `{"ok":true}` answer while staying cheap. The probe uses the provider's
 * default probe model from code metadata and a fixed budget: the connector no
 * longer carries a model or budget.
 */
const PROBE_MAX_OUTPUT_TOKENS = 512;

function failureMapping(failure: AiProviderFailure): {
  status: AiConnectorStatus;
  outcome: AiUsageOutcome;
  markStatus: boolean;
} {
  if (failure.kind === "quota") {
    return { status: "no_balance", outcome: "quota", markStatus: true };
  }
  if (failure.kind === "auth") {
    return { status: "error", outcome: "error", markStatus: true };
  }
  if (failure.kind === "rate_limited") {
    return { status: "error", outcome: "rate_limited", markStatus: true };
  }
  return { status: "error", outcome: "error", markStatus: false };
}

export function createAiGateway(deps: AiGatewayDeps): AiGateway {
  const now = deps.now ?? (() => new Date());
  const transport: AiTransport = deps.transport ?? ((input, init) => fetch(input, init));
  const usageDeps: AiUsageDeps = {
    connectors: { store: deps.connectors.store },
    usage: deps.usage,
    now,
  };

  async function extract(request: AiExtractRequest): Promise<ExtractionCompletion> {
    const rawSelections = [request.selection.primary, ...request.selection.fallbacks];
    const seen = new Set<string>();
    const selections = rawSelections.filter((selection) => {
      if (!selection || typeof selection.connectorId !== "string" || selection.connectorId === "") {
        return false;
      }
      if (typeof selection.model !== "string" || selection.model === "") return false;
      const key = `${selection.connectorId}\u0000${selection.model}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    let lastCode = "no_connector";
    let lastWasKeyFailure = false;
    let lastTooLarge: { estimated: number; max: number } | null = null;
    const estimatedInputTokens = estimateDocumentInputTokens(request.document);

    for (const selection of selections) {
      const id = selection.connectorId;
      const record = await deps.connectors.store.get(id);
      if (!record) {
        lastCode = "connector_not_found";
        lastWasKeyFailure = false;
        continue;
      }
      if (record.archivedAt !== null) {
        lastCode = "connector_archived";
        lastWasKeyFailure = false;
        continue;
      }
      if (record.status !== "active") {
        lastCode = `connector_${record.status}`;
        lastWasKeyFailure = false;
        continue;
      }
      if (record.keyStatus === "unreadable") {
        lastCode = "ai_key_unavailable";
        lastWasKeyFailure = true;
        continue;
      }

      let decrypted: { connector: AiConnectorView; apiKey: string };
      try {
        decrypted = await readAiConnectorKey(deps.connectors, id);
      } catch (error) {
        if (error instanceof DomainError && error.details?.reason === "ai_key_unavailable") {
          lastCode = "ai_key_unavailable";
          lastWasKeyFailure = true;
          continue;
        }
        if (error instanceof DomainError && error.code === "not_found") {
          lastCode = "connector_not_found";
          lastWasKeyFailure = false;
          continue;
        }
        throw error;
      }

      const connector = decrypted.connector;
      if (estimatedInputTokens > selection.maxInputTokens) {
        lastCode = "statement_too_large_for_connector";
        lastWasKeyFailure = false;
        lastTooLarge = { estimated: estimatedInputTokens, max: selection.maxInputTokens };
        continue;
      }
      const reservation = await reserveAiUsage(usageDeps, {
        connectorId: connector.id,
        model: selection.model,
        moduleKey: request.moduleKey,
        operation: request.operation,
        inputPriceMicrosPerMtok: selection.inputPriceMicrosPerMtok,
        outputPriceMicrosPerMtok: selection.outputPriceMicrosPerMtok,
        maxInputTokens: selection.maxInputTokens,
        maxOutputTokens: selection.maxOutputTokens,
      });
      const maxOutputTokens = Math.max(1, Math.trunc(selection.maxOutputTokens));

      try {
        const answer = await createProviderAdapter(connector.provider, transport).extract({
          connector,
          apiKey: decrypted.apiKey,
          document: request.document,
          schema: request.schema,
          model: selection.model,
          maxOutputTokens,
        });
        const costMicros = aiUsageCallCostMicros(selection, {
          inputTokens: answer.inputTokens,
          outputTokens: answer.outputTokens,
        });
        await consumeAiUsage(usageDeps, {
          connectorId: connector.id,
          model: selection.model,
          moduleKey: request.moduleKey,
          operation: request.operation,
          inputTokens: answer.inputTokens,
          outputTokens: answer.outputTokens,
          estimatedMicros: reservation.estimatedMicros,
          costMicros,
          outcome: "ok",
          reservationId: reservation.reservationId,
        });
        return {
          json: answer.json,
          connectorId: connector.id,
          model: answer.model,
          usage: {
            inputTokens: answer.inputTokens,
            outputTokens: answer.outputTokens,
            costMicros,
          },
        };
      } catch (error) {
        const failure =
          error instanceof AiProviderFailure
            ? error
            : new AiProviderFailure({ kind: "error", code: "provider_error" });
        const mapped = failureMapping(failure);
        await consumeAiUsage(usageDeps, {
          connectorId: connector.id,
          model: selection.model,
          moduleKey: request.moduleKey,
          operation: request.operation,
          inputTokens: 0,
          outputTokens: 0,
          estimatedMicros: reservation.estimatedMicros,
          costMicros: 0,
          outcome: mapped.outcome,
          reservationId: reservation.reservationId,
        });
        if (mapped.markStatus) {
          await deps.connectors.store.setStatus(connector.id, mapped.status, now().toISOString());
        }
        lastCode = failure.code;
        lastWasKeyFailure = false;
        continue;
      }
    }

    if (lastCode === "statement_too_large_for_connector" && lastTooLarge) {
      throw new DomainError("validation_failed", "The statement is too large for the selected connector", {
        reason: "statement_too_large_for_connector",
        estimated_input_tokens: lastTooLarge.estimated,
        max_input_tokens: lastTooLarge.max,
      });
    }
    throw new DomainError("conflict", "No AI connector could complete the request", {
      reason: lastWasKeyFailure ? "ai_key_unavailable" : "ai_unavailable",
      last_code: lastCode,
    });
  }

  async function complete(request: AiCompleteRequest): Promise<ExtractionCompletion> {
    return extract({
      moduleKey: request.moduleKey,
      operation: request.operation,
      selection: request.selection,
      document: { system: request.system, user: request.user, file: request.file ?? null },
      schema: request.jsonSchema,
    });
  }

  async function probe(input: {
    connector: AiConnectorView;
    apiKey: string;
  }): Promise<AiConnectorTestResult> {
    const started = now().getTime();
    const probeModel = AI_PROVIDER_PROBE_MODELS[input.connector.provider];
    try {
      await createProviderAdapter(input.connector.provider, transport).extract({
        connector: input.connector,
        apiKey: input.apiKey,
        document: PROBE_DOCUMENT,
        schema: PROBE_SCHEMA,
        model: probeModel,
        maxOutputTokens: PROBE_MAX_OUTPUT_TOKENS,
      });
      return {
        ok: true,
        error: null,
        latencyMs: Math.max(0, now().getTime() - started),
      };
    } catch (error) {
      const failure =
        error instanceof AiProviderFailure
          ? error
          : new AiProviderFailure({ kind: "error", code: "test_failed" });
      return {
        ok: false,
        error: failure.code,
        latencyMs: Math.max(0, now().getTime() - started),
      };
    }
  }

  return { extract, complete, probe };
}

