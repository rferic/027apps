import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AiProviderLogo } from "./ai-provider-logo";

describe("AiProviderLogo", () => {
  it("draws an official inline SVG mark for every supported provider", () => {
    for (const provider of ["openai", "gemini", "anthropic", "openrouter", "opencode_console"]) {
      const html = renderToStaticMarkup(<AiProviderLogo provider={provider} />);
      expect(html, provider).toContain("<svg");
      expect(html, provider).toContain(`data-provider="${provider}"`);
      expect(html, provider).toContain('aria-hidden="true"');
    }
  });

  it("keeps Gemini's four-colour gradient and Claude's terracotta mark", () => {
    const gemini = renderToStaticMarkup(<AiProviderLogo provider="gemini" />);
    expect(gemini).toContain("linearGradient");
    expect(gemini).toContain("var(--brand-gemini-blue)");
    expect(gemini).toContain("var(--brand-gemini-violet)");
    expect(gemini).toContain("var(--brand-gemini-rose)");
    expect(gemini).toContain("var(--brand-gemini-amber)");

    const claude = renderToStaticMarkup(<AiProviderLogo provider="anthropic" />);
    expect(claude).toContain("var(--brand-claude)");
  });

  it("paints OpenAI and OpenCode with their own brand art", () => {
    expect(renderToStaticMarkup(<AiProviderLogo provider="openai" />)).toContain("var(--brand-openai)");
    const opencode = renderToStaticMarkup(<AiProviderLogo provider="opencode_console" />);
    expect(opencode).toContain("var(--brand-opencode)");
    expect(opencode).toContain("var(--brand-opencode-frame)");
  });

  it("falls back to a neutral glyph for an unknown provider", () => {
    const html = renderToStaticMarkup(<AiProviderLogo provider="something-new" />);
    expect(html).toContain('data-provider="unknown"');
    expect(html).toContain("currentColor");
  });
});
