/**
 * How to obtain and connect each AI provider's API key. The Core owns the
 * provider list and fixed hosts; this catalogue only supplies the visual
 * tutorial in Ajustes → IA: short summary, numbered steps, optional note and
 * the provider's key console. The copy shows prefixes and placeholders, never
 * a usable key.
 */

import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { aiProviderMeta, type AiProviderId } from "@/lib/ai-providers";

export interface AiConnectGuide {
  provider: AiProviderId;
  title: string;
  summary: string;
  steps: string[];
  note?: string;
  consoleUrl: string;
  consoleLabel: string;
}

export function aiConnectGuide(provider: AiProviderId, messages: TranslationMap): AiConnectGuide;
export function aiConnectGuide(provider: string, messages: TranslationMap): AiConnectGuide | null;
export function aiConnectGuide(provider: string, messages: TranslationMap): AiConnectGuide | null {
  const meta = aiProviderMeta(provider);
  if (!meta) return null;

  const finish = t("Paste the key in the API key field and press {action}.", messages, {
    action: t("Test", messages),
  });
  const base = {
    provider: meta.id,
    title: t("How to connect {provider}", messages, { provider: meta.label }),
    consoleUrl: meta.keysUrl,
    consoleLabel: t("Open console", messages),
  };

  switch (meta.id) {
    case "openai":
      return {
        ...base,
        summary: t("Create an API key in your OpenAI project and paste it here.", messages),
        steps: [
          t("Sign in to platform.openai.com and create or pick a project.", messages),
          t("Open the API keys page at platform.openai.com/api-keys.", messages),
          t(
            "Choose “Create new secret key”, copy the key that starts with sk-... and keep it somewhere safe: it is only shown once.",
            messages,
          ),
          finish,
        ],
      };
    case "gemini":
      return {
        ...base,
        summary: t("Create an API key in Google AI Studio and paste it here.", messages),
        steps: [
          t("Sign in to aistudio.google.com/apikey with your Google account.", messages),
          t("Create an API key and pick or create a project.", messages),
          t("If the project asks for it, enable billing so the key works.", messages),
          finish,
        ],
      };
    case "anthropic":
      return {
        ...base,
        summary: t("Create an API key in the Anthropic console and paste it here.", messages),
        steps: [
          t("Sign in to console.anthropic.com/settings/keys.", messages),
          t(
            "Choose Create Key, give it a name and copy the key that starts with sk-ant-....",
            messages,
          ),
          finish,
        ],
        note: t("The key needs credits in your Anthropic account to work.", messages),
      };
    case "openrouter":
      return {
        ...base,
        summary: t("Create an API key in OpenRouter and paste it here.", messages),
        steps: [
          t("Sign in to openrouter.ai/keys.", messages),
          t(
            "Create a key, give it a name and copy the key that starts with sk-or-v1-....",
            messages,
          ),
          finish,
        ],
        note: t(
          "Usage is charged to the credits you buy in OpenRouter. Check your balance and usage in the console.",
          messages,
        ),
      };
    case "opencode_console":
      return {
        ...base,
        summary: t(
          "Copy the API key for your OpenCode Console account and paste it here.",
          messages,
        ),
        steps: [
          t("Sign in to console.opencode.ai with your OpenCode account.", messages),
          t("Open the API keys section of your account and create a key.", messages),
          t("Copy the key shown in the console.", messages),
          finish,
        ],
        note: t(
          "The model is the bare OpenCode Console id, such as glm-5.3-flash, without the opencode/ prefix. You can change it in advanced options.",
          messages,
        ),
      };
  }
}
