/**
 * Provider model catalogues and "Probar" defaults.
 *
 * The connector owns the provider account and the credential; the model is
 * chosen per module in its settings. This module is the Core's read-only model
 * discovery: every provider has a fixed host (never supplied by the caller),
 * the key is only sent to that host and never logged or returned, and the
 * response is normalized to the same option shape for the panel select.
 *
 * When the provider call fails or returns nothing (or the provider does not
 * expose pricing), the curated catalogue in code keeps the select usable —
 * offline — with recommended cheap models and prices in micros per Mtok. A
 * model without known pricing is returned without prices so the panel asks for
 * them explicitly instead of assuming a wrong number.
 */

import type { AiConnectorDeps, AiProvider } from "./connectors";
import { readAiConnectorKey } from "./connectors";

export type AiTransport = (input: string, init?: RequestInit) => Promise<Response>;

export interface AiModelOption {
  model: string;
  label?: string;
  input_price_micros_per_mtok?: number;
  output_price_micros_per_mtok?: number;
  max_input_tokens?: number;
  max_output_tokens?: number;
  recommended?: boolean;
}

export interface AiModelCatalog {
  provider: AiProvider;
  source: "provider" | "curated";
  models: AiModelOption[];
}

/** The model the admin "Probar" uses for each provider (cheap and capable). */
export const AI_PROVIDER_PROBE_MODELS: Readonly<Record<AiProvider, string>> = {
  openai: "gpt-5-nano",
  gemini: "gemini-2.5-flash-lite",
  opencode_console: "glm-5.3-flash",
  anthropic: "claude-haiku-4-5",
  openrouter: "openai/gpt-4.1-mini",
};

const OPENAI_CURATED: readonly AiModelOption[] = [
  {
    model: "gpt-5-nano",
    label: "GPT-5 Nano",
    input_price_micros_per_mtok: 50_000,
    output_price_micros_per_mtok: 400_000,
    max_input_tokens: 400_000,
    max_output_tokens: 128_000,
    recommended: true,
  },
  {
    model: "gpt-4.1-mini",
    label: "GPT-4.1 mini",
    input_price_micros_per_mtok: 400_000,
    output_price_micros_per_mtok: 1_600_000,
    max_input_tokens: 1_047_576,
    max_output_tokens: 32_768,
  },
  {
    model: "gpt-4o-mini",
    label: "GPT-4o mini",
    input_price_micros_per_mtok: 150_000,
    output_price_micros_per_mtok: 600_000,
    max_input_tokens: 128_000,
    max_output_tokens: 16_384,
  },
  {
    model: "gpt-5-mini",
    label: "GPT-5 mini",
    input_price_micros_per_mtok: 250_000,
    output_price_micros_per_mtok: 2_000_000,
    max_input_tokens: 400_000,
    max_output_tokens: 128_000,
  },
];

const GEMINI_CURATED: readonly AiModelOption[] = [
  {
    model: "gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash-Lite",
    input_price_micros_per_mtok: 75_000,
    output_price_micros_per_mtok: 300_000,
    max_input_tokens: 1_048_576,
    max_output_tokens: 65_536,
    recommended: true,
  },
  {
    model: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    input_price_micros_per_mtok: 300_000,
    output_price_micros_per_mtok: 2_500_000,
    max_input_tokens: 1_048_576,
    max_output_tokens: 65_536,
  },
  {
    model: "gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    input_price_micros_per_mtok: 1_250_000,
    output_price_micros_per_mtok: 10_000_000,
    max_input_tokens: 2_097_152,
    max_output_tokens: 65_536,
  },
];

const ANTHROPIC_CURATED: readonly AiModelOption[] = [
  {
    model: "claude-haiku-4-5",
    label: "Claude Haiku 4.5",
    input_price_micros_per_mtok: 1_000_000,
    output_price_micros_per_mtok: 5_000_000,
    max_input_tokens: 200_000,
    max_output_tokens: 64_000,
    recommended: true,
  },
  {
    model: "claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    input_price_micros_per_mtok: 3_000_000,
    output_price_micros_per_mtok: 15_000_000,
    max_input_tokens: 200_000,
    max_output_tokens: 64_000,
  },
  {
    model: "claude-opus-4-1",
    label: "Claude Opus 4.1",
    input_price_micros_per_mtok: 15_000_000,
    output_price_micros_per_mtok: 75_000_000,
    max_input_tokens: 200_000,
    max_output_tokens: 32_000,
  },
];

const OPENROUTER_CURATED: readonly AiModelOption[] = [
  {
    model: "openai/gpt-4.1-mini",
    label: "OpenAI GPT-4.1 mini",
    input_price_micros_per_mtok: 400_000,
    output_price_micros_per_mtok: 1_600_000,
    max_input_tokens: 1_047_576,
    max_output_tokens: 32_768,
    recommended: true,
  },
  {
    model: "openai/gpt-4o-mini",
    label: "OpenAI GPT-4o mini",
    input_price_micros_per_mtok: 150_000,
    output_price_micros_per_mtok: 600_000,
    max_input_tokens: 128_000,
    max_output_tokens: 16_384,
  },
  {
    model: "google/gemini-2.5-flash",
    label: "Google Gemini 2.5 Flash",
    input_price_micros_per_mtok: 300_000,
    output_price_micros_per_mtok: 2_500_000,
    max_input_tokens: 1_048_576,
    max_output_tokens: 65_536,
  },
  {
    model: "anthropic/claude-haiku-4.5",
    label: "Anthropic Claude Haiku 4.5",
    input_price_micros_per_mtok: 1_000_000,
    output_price_micros_per_mtok: 5_000_000,
    max_input_tokens: 200_000,
    max_output_tokens: 64_000,
  },
];

const OPENCODE_CONSOLE_CURATED: readonly AiModelOption[] = [
  {
    model: "glm-5.3-flash",
    label: "GLM 5.3 Flash",
    input_price_micros_per_mtok: 100_000,
    output_price_micros_per_mtok: 400_000,
    max_input_tokens: 128_000,
    max_output_tokens: 16_000,
    recommended: true,
  },
  {
    model: "deepseek-v4.1-flash",
    label: "DeepSeek V4.1 Flash",
    input_price_micros_per_mtok: 200_000,
    output_price_micros_per_mtok: 800_000,
    max_input_tokens: 128_000,
    max_output_tokens: 16_000,
  },
];

/** Curated fallback catalogue per provider, in micros per Mtok. */
export const AI_PROVIDER_CURATED_MODELS: Readonly<
  Record<AiProvider, readonly AiModelOption[]>
> = {
  openai: OPENAI_CURATED,
  gemini: GEMINI_CURATED,
  anthropic: ANTHROPIC_CURATED,
  openrouter: OPENROUTER_CURATED,
  opencode_console: OPENCODE_CONSOLE_CURATED,
};

export function curatedAiModels(provider: AiProvider): AiModelOption[] {
  return AI_PROVIDER_CURATED_MODELS[provider].map((option) => ({ ...option }));
}

export function aiProviderModelsUrl(provider: AiProvider): string {
  switch (provider) {
    case "openai":
      return "https://api.openai.com/v1/models";
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta/models";
    case "opencode_console":
      return "https://opencode.ai/inference/v1/models";
    case "anthropic":
      return "https://api.anthropic.com/v1/models";
    case "openrouter":
      return "https://openrouter.ai/api/v1/models";
    default: {
      const exhausted: never = provider;
      throw new Error(`Unknown AI provider: ${String(exhausted)}`);
    }
  }
}

function modelRequestHeaders(provider: AiProvider, apiKey: string): Record<string, string> {
  switch (provider) {
    case "anthropic":
      return {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      };
    case "gemini":
      return { "x-goog-api-key": apiKey };
    default:
      return { authorization: `Bearer ${apiKey}` };
  }
}

function nonNegativeInt(value: unknown): number | undefined {
  if (typeof value === "string" && value.trim() !== "") value = Number(value);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.trunc(value);
}

function positiveInt(value: unknown): number | undefined {
  const parsed = nonNegativeInt(value);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

/** OpenRouter prices are USD per token; micros per Mtok = price × 1e12. */
function pricePerTokenToMicrosPerMtok(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const price = typeof value === "string" ? Number(value) : value;
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) return undefined;
  return Math.round(price * 1_000_000_000_000);
}

function curatedFor(provider: AiProvider, model: string): AiModelOption | undefined {
  return AI_PROVIDER_CURATED_MODELS[provider].find((option) => option.model === model);
}

function mergeCurated(provider: AiProvider, option: AiModelOption): AiModelOption {
  const curated = curatedFor(provider, option.model);
  if (!curated) return option;
  return {
    model: option.model,
    label: option.label ?? curated.label,
    input_price_micros_per_mtok:
      option.input_price_micros_per_mtok ?? curated.input_price_micros_per_mtok,
    output_price_micros_per_mtok:
      option.output_price_micros_per_mtok ?? curated.output_price_micros_per_mtok,
    max_input_tokens: option.max_input_tokens ?? curated.max_input_tokens,
    max_output_tokens: option.max_output_tokens ?? curated.max_output_tokens,
    ...(curated.recommended ? { recommended: true } : {}),
  };
}

function pricePair(
  entry: Record<string, unknown>,
  provider: AiProvider,
): Pick<AiModelOption, "input_price_micros_per_mtok" | "output_price_micros_per_mtok"> {
  const explicitInput = nonNegativeInt(
    entry.input_price_micros_per_mtok ?? entry.inputPriceMicrosPerMtok,
  );
  const explicitOutput = nonNegativeInt(
    entry.output_price_micros_per_mtok ?? entry.outputPriceMicrosPerMtok,
  );
  if (explicitInput !== undefined || explicitOutput !== undefined) {
    return {
      ...(explicitInput !== undefined ? { input_price_micros_per_mtok: explicitInput } : {}),
      ...(explicitOutput !== undefined ? { output_price_micros_per_mtok: explicitOutput } : {}),
    };
  }
  if (provider === "openrouter" || provider === "opencode_console") {
    const pricing = entry.pricing;
    if (pricing && typeof pricing === "object") {
      const record = pricing as Record<string, unknown>;
      const prompt = pricePerTokenToMicrosPerMtok(record.prompt);
      const completion = pricePerTokenToMicrosPerMtok(record.completion);
      if (prompt !== undefined || completion !== undefined) {
        return {
          ...(prompt !== undefined ? { input_price_micros_per_mtok: prompt } : {}),
          ...(completion !== undefined ? { output_price_micros_per_mtok: completion } : {}),
        };
      }
    }
  }
  return {};
}

function limitsFrom(
  entry: Record<string, unknown>,
): Pick<AiModelOption, "max_input_tokens" | "max_output_tokens"> {
  const topProvider =
    entry.top_provider && typeof entry.top_provider === "object"
      ? (entry.top_provider as Record<string, unknown>)
      : {};
  const maxInput =
    positiveInt(
      entry.max_input_tokens ??
        entry.context_length ??
        entry.contextLength ??
        topProvider.context_length,
    );
  const maxOutput = positiveInt(
    entry.max_output_tokens ??
      entry.max_completion_tokens ??
      topProvider.max_completion_tokens,
  );
  return {
    ...(maxInput !== undefined ? { max_input_tokens: maxInput } : {}),
    ...(maxOutput !== undefined ? { max_output_tokens: maxOutput } : {}),
  };
}

function normalizeEntry(
  entry: unknown,
  provider: AiProvider,
  fields: { id: (raw: Record<string, unknown>) => string; label: (raw: Record<string, unknown>, id: string) => string | undefined },
): AiModelOption | null {
  if (!entry || typeof entry !== "object") return null;
  const raw = entry as Record<string, unknown>;
  const model = fields.id(raw).trim();
  if (model === "") return null;
  const label = fields.label(raw, model);
  const option: AiModelOption = {
    model,
    ...(label ? { label } : {}),
    ...pricePair(raw, provider),
    ...limitsFrom(raw),
  };
  return mergeCurated(provider, option);
}

function normalizeProviderResponse(provider: AiProvider, body: unknown): AiModelOption[] {
  if (Array.isArray(body)) {
    return body.flatMap((entry) => {
      const normalized = normalizeEntry(entry, provider, {
        id: (raw) => String(raw.id ?? raw.model ?? raw.name ?? ""),
        label: (raw) => (typeof raw.label === "string" ? raw.label : undefined),
      });
      return normalized ? [normalized] : [];
    });
  }
  if (!body || typeof body !== "object") return [];
  const record = body as Record<string, unknown>;

  switch (provider) {
    case "openai":
    case "openrouter":
    case "opencode_console": {
      const data = Array.isArray(record.data) ? record.data : [];
      return data.flatMap((entry) => {
        const normalized = normalizeEntry(entry, provider, {
          id: (raw) => String(raw.id ?? ""),
          label: (raw) => {
            if (typeof raw.label === "string") return raw.label;
            if (typeof raw.name === "string") return raw.name;
            return undefined;
          },
        });
        return normalized ? [normalized] : [];
      });
    }
    case "anthropic": {
      const data = Array.isArray(record.data) ? record.data : [];
      return data.flatMap((entry) => {
        const normalized = normalizeEntry(entry, provider, {
          id: (raw) => String(raw.id ?? ""),
          label: (raw) =>
            typeof raw.display_name === "string" ? raw.display_name : undefined,
        });
        return normalized ? [normalized] : [];
      });
    }
    case "gemini": {
      const models = Array.isArray(record.models) ? record.models : [];
      return models.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const raw = entry as Record<string, unknown>;
        const methods = Array.isArray(raw.supportedGenerationMethods)
          ? raw.supportedGenerationMethods
          : null;
        if (methods && !methods.includes("generateContent")) return [];
        const normalized = normalizeEntry(entry, provider, {
          id: (value) => {
            const name = String(value.name ?? value.id ?? "");
            return name.startsWith("models/") ? name.slice("models/".length) : name;
          },
          label: (value) =>
            typeof value.displayName === "string" ? value.displayName : undefined,
        });
        if (!normalized) return [];
        return [
          mergeCurated(provider, {
            ...normalized,
            ...(positiveInt(raw.inputTokenLimit) !== undefined
              ? { max_input_tokens: positiveInt(raw.inputTokenLimit) }
              : {}),
            ...(positiveInt(raw.outputTokenLimit) !== undefined
              ? { max_output_tokens: positiveInt(raw.outputTokenLimit) }
              : {}),
          }),
        ];
      });
    }
    default: {
      const exhausted: never = provider;
      return exhausted;
    }
  }
}

function sortModelOptions(provider: AiProvider, options: AiModelOption[]): AiModelOption[] {
  const curatedIndex = new Map(
    AI_PROVIDER_CURATED_MODELS[provider].map((option, index) => [option.model, index]),
  );
  return [...options].sort((left, right) => {
    const leftCurated = curatedIndex.get(left.model);
    const rightCurated = curatedIndex.get(right.model);
    if (leftCurated !== undefined || rightCurated !== undefined) {
      return (
        (leftCurated ?? Number.MAX_SAFE_INTEGER) -
        (rightCurated ?? Number.MAX_SAFE_INTEGER)
      );
    }
    const leftPrice = left.input_price_micros_per_mtok;
    const rightPrice = right.input_price_micros_per_mtok;
    if (leftPrice !== rightPrice) {
      if (leftPrice === undefined) return 1;
      if (rightPrice === undefined) return -1;
      return leftPrice - rightPrice;
    }
    return left.model.localeCompare(right.model);
  });
}

/**
 * Calls the provider's fixed-host model-list endpoint and normalizes its
 * answer. Errors are thrown plainly; the caller decides whether to fall back.
 */
export async function fetchAiProviderModels(
  provider: AiProvider,
  apiKey: string,
  transport: AiTransport = fetch,
): Promise<AiModelOption[]> {
  const response = await transport(aiProviderModelsUrl(provider), {
    method: "GET",
    headers: modelRequestHeaders(provider, apiKey),
  });
  if (!response.ok) {
    throw new Error(`provider model list answered HTTP ${response.status}`);
  }
  const body: unknown = await response.json();
  const seen = new Set<string>();
  const normalized = normalizeProviderResponse(provider, body).filter((option) => {
    if (seen.has(option.model)) return false;
    seen.add(option.model);
    return true;
  });
  return sortModelOptions(provider, normalized);
}

/** Provider list with the curated fallback when it fails or returns nothing. */
export async function listAiProviderModels(
  provider: AiProvider,
  apiKey: string,
  transport: AiTransport = fetch,
): Promise<AiModelCatalog> {
  try {
    const models = await fetchAiProviderModels(provider, apiKey, transport);
    if (models.length > 0) return { provider, source: "provider", models };
  } catch {
    // A provider outage, bad key or malformed answer never breaks the select:
    // the curated list keeps the UI usable and the admin can still pick a model.
  }
  return {
    provider,
    source: "curated",
    models: curatedAiModels(provider),
  };
}

/**
 * Decrypts the connector key and reads the provider's model catalogue. A key
 * that cannot be decrypted fails closed through `readAiConnectorKey` (marks
 * the connector unreadable) and never reaches the provider list.
 */
export async function readAiConnectorModels(
  deps: AiConnectorDeps,
  id: string,
  transport?: AiTransport,
): Promise<AiModelCatalog> {
  const decrypted = await readAiConnectorKey(deps, id);
  return listAiProviderModels(decrypted.connector.provider, decrypted.apiKey, transport);
}
