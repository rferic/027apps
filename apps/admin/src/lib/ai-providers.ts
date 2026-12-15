/**
 * The AI providers an instance connector can use. The Core owns the fixed host
 * and transport of each provider; the panel only owns its presentation: label,
 * one-line description, a sensible default model, a key placeholder and the
 * official console where the administrator obtains the key.
 */

export type AiProviderId =
  | "openai"
  | "gemini"
  | "anthropic"
  | "openrouter"
  | "opencode_console";

export interface AiProviderMeta {
  id: AiProviderId;
  /** Brand name, never translated. */
  label: string;
  /** English catalog key for the one-line description. */
  descriptionKey: string;
  defaultModel: string;
  keyPlaceholder: string;
  keysUrl: string;
}

export const AI_PROVIDERS: readonly AiProviderMeta[] = [
  {
    id: "openai",
    label: "OpenAI",
    descriptionKey: "GPT models from OpenAI.",
    defaultModel: "gpt-5-mini",
    keyPlaceholder: "sk-...",
    keysUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    descriptionKey: "Gemini models from Google.",
    defaultModel: "gemini-2.5-flash",
    keyPlaceholder: "AIza...",
    keysUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "anthropic",
    label: "Claude (Anthropic)",
    descriptionKey: "Claude models from Anthropic.",
    defaultModel: "claude-sonnet-4-5",
    keyPlaceholder: "sk-ant-...",
    keysUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    descriptionKey: "One key for models from many providers.",
    defaultModel: "openai/gpt-4.1-mini",
    keyPlaceholder: "sk-or-...",
    keysUrl: "https://openrouter.ai/keys",
  },
  {
    id: "opencode_console",
    label: "OpenCode Console",
    descriptionKey: "Hosted models with no retention; the recommended option.",
    defaultModel: "opencode/gpt-5-nano",
    keyPlaceholder: "oc-...",
    keysUrl: "https://console.opencode.ai",
  },
];

const BY_ID = new Map<string, AiProviderMeta>(
  AI_PROVIDERS.map((provider) => [provider.id, provider]),
);

export function aiProviderMeta(provider: string): AiProviderMeta | undefined {
  return BY_ID.get(provider);
}

/** Brand label, or the raw id for a provider this panel does not know yet. */
export function aiProviderLabel(provider: string): string {
  return aiProviderMeta(provider)?.label ?? provider;
}

export function aiProviderDefaultModel(provider: string): string {
  return aiProviderMeta(provider)?.defaultModel ?? "";
}

export function aiProviderKeysUrl(provider: string): string | null {
  return aiProviderMeta(provider)?.keysUrl ?? null;
}
