import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, aiProviderDefaultModel } from "./ai-providers";

describe("AI provider metadata", () => {
  it("defaults OpenCode Console to the bare glm-5.3-flash model id", () => {
    const model = aiProviderDefaultModel("opencode_console");

    expect(model).toBe("glm-5.3-flash");
    expect(model).not.toContain("opencode/");
  });

  it("keeps each provider's default model in the format its API expects", () => {
    const defaults = Object.fromEntries(AI_PROVIDERS.map((provider) => [provider.id, provider.defaultModel]));

    expect(defaults.openai).toBe("gpt-5-mini");
    expect(defaults.gemini).toBe("gemini-2.5-flash");
    expect(defaults.anthropic).toBe("claude-sonnet-4-5");
    expect(defaults.openrouter).toBe("openai/gpt-4.1-mini");
    expect(defaults.openrouter).toMatch(/^[^/]+\/[^/]+$/);
    for (const id of ["openai", "gemini", "anthropic", "opencode_console"] as const) {
      expect(defaults[id], id).not.toContain("/");
    }
  });
});
