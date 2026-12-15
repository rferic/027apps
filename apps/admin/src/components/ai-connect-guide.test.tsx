import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getDictionary } from "@027apps/i18n/dictionary.js";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/panel/settings/ai",
}));

import { aiConnectGuide } from "@/lib/ai-connect-guide";
import { AI_PROVIDERS } from "@/lib/ai-providers";
import { ConnectorForm } from "./ai-connector-form";
import {
  AiConnectorsManager,
  type AiConnectorManagerRow,
} from "./ai-connectors-manager";
import {
  AiConnectGuideButton,
  AiConnectGuideDialog,
  connectGuideReducer,
} from "./ai-connect-guide";

function connector(overrides: Partial<AiConnectorManagerRow> = {}): AiConnectorManagerRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Gemini",
    provider: "gemini",
    model: "gemini-2.5-flash",
    apiKeyLast4: "wxyz",
    keyStatus: "ok",
    status: "active",
    statusChangedAt: null,
    lastTestAt: null,
    lastTestOk: null,
    lastTestError: null,
    inputPriceMicrosPerMtok: 3_000_000,
    outputPriceMicrosPerMtok: 15_000_000,
    maxInputTokens: 32000,
    maxOutputTokens: 8000,
    monthlyCapMicros: 100_000_000,
    monthlySpentMicros: 60_000_000,
    billingCurrency: "EUR",
    zeroRetentionConfirmedAt: null,
    zeroRetentionConfirmedBy: null,
    sortOrder: 0,
    archivedAt: null,
    createdBy: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function renderDialog(
  provider: (typeof AI_PROVIDERS)[number]["id"] | null,
  messages: Record<string, string> = {},
): string {
  return renderToStaticMarkup(
    <AiConnectGuideDialog provider={provider} messages={messages} onClose={() => {}} />,
  );
}

describe("aiConnectGuide", () => {
  it("builds the steps, console URL and note for every provider", () => {
    for (const meta of AI_PROVIDERS) {
      const guide = aiConnectGuide(meta.id, {});
      expect(guide.title, meta.id).toContain(meta.label);
      expect(guide.consoleUrl, meta.id).toBe(meta.keysUrl);
      expect(guide.consoleLabel, meta.id).toBe("Open console");
      expect(guide.steps.at(-1), meta.id).toBe(
        "Paste the key in the API key field and press Test.",
      );
      expect(guide.summary.length, meta.id).toBeGreaterThan(10);
    }
  });

  it("matches each provider's console and key instructions", () => {
    const openai = aiConnectGuide("openai", {});
    expect(openai.steps.join(" ")).toContain("create or pick a project");
    expect(openai.steps.join(" ")).toContain("platform.openai.com/api-keys");
    expect(openai.steps.join(" ")).toContain("Create new secret key");
    expect(openai.steps.join(" ")).toContain("sk-...");

    const gemini = aiConnectGuide("gemini", {});
    expect(gemini.steps.join(" ")).toContain("aistudio.google.com/apikey");
    expect(gemini.steps.join(" ")).toContain("Create an API key");
    expect(gemini.steps.join(" ")).toContain("billing");

    const anthropic = aiConnectGuide("anthropic", {});
    expect(anthropic.steps.join(" ")).toContain("console.anthropic.com/settings/keys");
    expect(anthropic.steps.join(" ")).toContain("Create Key");
    expect(anthropic.steps.join(" ")).toContain("sk-ant-...");
    expect(anthropic.note).toContain("credits");

    const openrouter = aiConnectGuide("openrouter", {});
    expect(openrouter.steps.join(" ")).toContain("openrouter.ai/keys");
    expect(openrouter.steps.join(" ")).toContain("sk-or-v1-...");
    expect(openrouter.note).toContain("credits");

    const opencode = aiConnectGuide("opencode_console", {});
    expect(opencode.steps.join(" ")).toContain("console.opencode.ai");
    expect(opencode.steps.join(" ")).toContain("API keys");
    expect(opencode.summary).toContain("OpenCode Console");
    expect(opencode.note).toContain("bare OpenCode Console id");
    expect(opencode.note).toContain("without the opencode/ prefix");
    expect(opencode.note).toContain("advanced options");
  });

  it("renders the translated Spanish guide with Probar as the button", () => {
    const guide = aiConnectGuide("openai", getDictionary("es"));

    expect(guide.title).toBe("Cómo conectar OpenAI");
    expect(guide.consoleLabel).toBe("Abrir consola");
    expect(guide.steps.at(-1)).toBe("Pega la clave en el formulario y pulsa Probar.");
  });
});

describe("AiConnectGuideDialog", () => {
  it("shows the provider logo, title, summary, numbered steps, note and external console link", () => {
    const html = renderDialog("anthropic");

    expect(html).toContain("<dialog");
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="');
    expect(html).toContain('data-provider="anthropic"');
    expect(html).toContain("How to connect Claude (Anthropic)");
    expect(html).toContain("Create an API key in the Anthropic console and paste it here.");
    expect(html).toContain("<ol");
    expect(html).toContain("console.anthropic.com/settings/keys");
    expect(html).toContain("sk-ant-...");
    expect(html).toContain("credits in your Anthropic account");
    expect(html).toContain('href="https://console.anthropic.com/settings/keys"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Open console");
    expect(html).toContain('aria-label="Close"');
  });

  it("links each provider to its own key console", () => {
    for (const meta of AI_PROVIDERS) {
      const html = renderDialog(meta.id);
      expect(html, meta.id).toContain(`href="${meta.keysUrl}"`);
      expect(html, meta.id).toContain(`data-provider="${meta.id}"`);
    }
  });

  it("renders the Spanish copy when the panel language is Spanish", () => {
    const html = renderDialog("openai", getDictionary("es"));

    expect(html).toContain("Cómo conectar OpenAI");
    expect(html).toContain("Pega la clave en el formulario y pulsa Probar.");
    expect(html).toContain("Abrir consola");
  });

  it("renders no tutorial content when closed", () => {
    const html = renderDialog(null);

    expect(html).toContain("<dialog");
    expect(html).not.toContain("How to connect");
    expect(html).not.toContain("Open console");
    expect(html).not.toContain("<ol");
    expect(html).not.toContain("data-provider=");
  });

  it("never renders a full key for any provider", () => {
    for (const meta of AI_PROVIDERS) {
      const html = renderDialog(meta.id);
      expect(html, meta.id).not.toMatch(/(?:sk|oc)-[A-Za-z0-9_-]{12,}/);
      expect(html, meta.id).not.toContain("undefined");
    }
  });
});

describe("connect guide state", () => {
  it("opens on the chosen provider and closes back to nothing", () => {
    const opened = connectGuideReducer(null, { type: "open", provider: "gemini" });
    expect(opened).toBe("gemini");
    expect(connectGuideReducer(opened, { type: "close" })).toBeNull();
  });
});

describe("connect guide entry points", () => {
  it("offers the trigger on the connector form and opens the selected provider's guide", () => {
    const html = renderToStaticMarkup(
      <ConnectorForm
        mode="create"
        messages={{}}
        onCancel={() => {}}
        onSaved={() => {}}
      />,
    );

    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-label="How to connect OpenAI"');
    expect(html).toContain(">How to connect</button>");
    // The dialog starts closed: no steps or console link leak into the form.
    expect(html).not.toContain("Open console");
  });

  it("offers the trigger in the edit form without exposing the stored key", () => {
    const html = renderToStaticMarkup(
      <ConnectorForm
        mode="edit"
        connector={connector({ provider: "openai", apiKeyLast4: "wxyz" })}
        messages={{}}
        onCancel={() => {}}
        onSaved={() => {}}
      />,
    );

    expect(html).toContain('aria-label="How to connect OpenAI"');
    expect(html).toContain("····wxyz");
    expect(html).not.toContain("sk-proj-");
    expect(html).not.toContain("Open console");
  });

  it("offers the trigger on each active connector card for its provider", () => {
    const html = renderToStaticMarkup(
      <AiConnectorsManager
        connectors={[
          connector({ provider: "gemini" }),
          connector({
            id: "00000000-0000-4000-8000-000000000002",
            name: "OpenRouter",
            provider: "openrouter",
          }),
        ]}
        locale="en"
        timeZone="UTC"
        messages={{}}
      />,
    );

    expect(html).toContain('aria-label="How to connect Google Gemini"');
    expect(html).toContain('aria-label="How to connect OpenRouter"');
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(2);
    expect(html).not.toContain("Open console");
  });

  it("renders the reusable trigger closed until opened", () => {
    const html = renderToStaticMarkup(
      <AiConnectGuideButton provider="opencode_console" messages={{}} />,
    );

    expect(html).toContain(">How to connect</button>");
    expect(html).toContain('aria-label="How to connect OpenCode Console"');
    expect(html).toContain("<dialog");
    expect(html).not.toContain("/inference/openai");
    expect(html).not.toContain("Open console");
  });
});
