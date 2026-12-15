import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, aiProviderKeysUrl, aiProviderLabel, aiProviderMeta } from "./ai-providers";

describe("AI provider metadata", () => {
  it("lists the five fixed-host providers with their key consoles", () => {
    expect(AI_PROVIDERS.map((provider) => provider.id)).toEqual([
      "openai",
      "gemini",
      "anthropic",
      "openrouter",
      "opencode_console",
    ]);
    for (const provider of AI_PROVIDERS) {
      expect(provider.label.length).toBeGreaterThan(0);
      expect(provider.descriptionKey.length).toBeGreaterThan(0);
      expect(provider.keysUrl).toMatch(/^https:\/\//);
    }
    expect(aiProviderLabel("opencode_console")).toBe("OpenCode Console");
    expect(aiProviderMeta("unknown")).toBeUndefined();
    expect(aiProviderKeysUrl("openai")).toBe("https://platform.openai.com/api-keys");
  });

  it("keeps model selection out of the connector metadata", () => {
    for (const provider of AI_PROVIDERS) {
      expect(provider).not.toHaveProperty("defaultModel");
    }
  });
});
