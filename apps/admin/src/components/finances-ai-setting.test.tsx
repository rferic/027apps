import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ModuleSettingsForm, type ModuleSettingItem } from "@/components/ui/module-setting-form";

vi.mock("@/lib/module-settings-actions", () => ({
  saveSettingAction: vi.fn(),
  saveModuleSettingValueAction: vi.fn(),
}));

vi.mock("@/lib/ai-connector-mutations", () => ({
  loadAiConnectorModels: vi.fn(async () => ({ ok: false })),
}));

import { FinancesAiSetting, type FinancesAiConnectorChoice } from "./finances-ai-setting";

const CONNECTOR = "00000000-0000-4000-8000-000000000001";
const FALLBACK = "00000000-0000-4000-8000-000000000002";
const CONNECTORS: FinancesAiConnectorChoice[] = [
  {
    id: CONNECTOR,
    name: "OpenCode Console",
    provider: "opencode_console",
    status: "active",
    keyStatus: "ok",
  },
  {
    id: FALLBACK,
    name: "OpenAI",
    provider: "openai",
    status: "active",
    keyStatus: "ok",
  },
];

const STORED = JSON.stringify({
  primary: {
    connector_id: CONNECTOR,
    model: "glm-5.3-flash",
    input_price_micros_per_mtok: 100_000,
    output_price_micros_per_mtok: 400_000,
    max_input_tokens: 128_000,
    max_output_tokens: 16_000,
  },
  fallbacks: [
    {
      connector_id: FALLBACK,
      model: "gpt-5-nano",
      input_price_micros_per_mtok: 50_000,
      output_price_micros_per_mtok: 400_000,
      max_input_tokens: 400_000,
      max_output_tokens: 128_000,
    },
    {
      connector_id: FALLBACK,
      model: "gpt-4o-mini",
      input_price_micros_per_mtok: 150_000,
      output_price_micros_per_mtok: 600_000,
      max_input_tokens: 128_000,
      max_output_tokens: 16_384,
    },
  ],
});

function storedFor(connectorId: string): string {
  return JSON.stringify({
    primary: {
      connector_id: connectorId,
      model: "test-model",
      input_price_micros_per_mtok: 100_000,
      output_price_micros_per_mtok: 400_000,
      max_input_tokens: 128_000,
      max_output_tokens: 16_000,
    },
    fallbacks: [],
  });
}

function renderWith({
  initialValue = STORED,
  connectors = CONNECTORS,
}: {
  initialValue?: string;
  connectors?: FinancesAiConnectorChoice[];
} = {}) {
  return renderToStaticMarkup(
    <FinancesAiSetting
      moduleKey="finances"
      settingKey="finances.ai"
      initialValue={initialValue}
      connectors={connectors}
      label="AI connector and model"
      help="Connector and model used for scanned statements."
      messages={{}}
    />,
  );
}

function render() {
  return renderWith();
}

describe("Finanzas AI module setting control", () => {
  it("renders inside the standard module settings form with connector and model selects, fallbacks and the AI settings link", () => {
    const html = render();

    expect(html).toContain("AI connector and model");
    expect(html).toContain("finances.ai");
    expect(html).toContain("Primary connector and model");
    expect(html).toContain("Fallback 1");
    expect(html).toContain("Connector");
    expect(html).toContain("Model");
    expect(html).toContain("OpenCode Console");
    expect(html).toContain("OpenAI");
    expect(html).toContain('href="/panel/settings/ai"');
    expect(html).toContain("Add fallback");
    expect(html).toContain("Move up");
    expect(html).toContain("Move down");
    expect(html).toContain("Remove");
    expect(html).toContain("Other model…");
    expect(html).toContain("Input price (€/Mtok)");
    expect(html).toContain("Max input tokens");
    // Stored prices are shown in euros per Mtok, reloaded from the setting.
    expect(html).toContain('value="0.1"');
    expect(html).toContain('value="0.4"');
    expect(html).toContain('value="128000"');
    // Selected values are restored from the saved setting.
    expect(html).toContain(`value="${CONNECTOR}" selected=""`);
    expect(html).toContain(`value="${FALLBACK}" selected=""`);
  });

  it("renders every connector and model select with the shared centred chevron control", () => {
    const html = render();
    const selects = html.match(/<select\b[^>]*>/g) ?? [];

    // Primary, fallback 1 and fallback 2 each have a connector and a model select.
    expect(selects).toHaveLength(6);
    for (const select of selects) {
      expect(select).toContain("appearance-none");
      expect(select).toContain("min-h-11");
      expect(select).toContain("pl-10");
      expect(select).toContain("pr-8");
      expect(select).not.toContain("h-9");
      expect(select).not.toContain("sm:h-10");
    }
    expect(html.match(/<span class="relative flex min-w-0">/g)).toHaveLength(6);
    // One centred chevron and one leading provider logo per select.
    expect(
      html.match(/class="pointer-events-none absolute inset-y-0 right-3 flex items-center/g),
    ).toHaveLength(6);
    expect(
      html.match(/class="pointer-events-none absolute inset-y-0 left-3 flex items-center/g),
    ).toHaveLength(6);
  });

  it("shows the provider logo of the selected connector in primary and fallback connectors and models", () => {
    const html = render();

    // Primary uses OpenCode Console (2 controls); both fallbacks use OpenAI (4 controls).
    expect(html.match(/data-provider="opencode_console"/g)).toHaveLength(2);
    expect(html.match(/data-provider="openai"/g)).toHaveLength(4);
    expect(html).not.toContain('data-provider="unknown"');
  });

  it.each([
    ["openai", "OpenAI"],
    ["gemini", "Google Gemini"],
    ["anthropic", "Claude (Anthropic)"],
    ["openrouter", "OpenRouter"],
    ["opencode_console", "OpenCode Console"],
  ] as const)("shows the %s provider logo when that provider is selected", (provider, name) => {
    const connectorId = "00000000-0000-4000-8000-000000000010";
    const html = renderWith({
      connectors: [
        {
          id: connectorId,
          name,
          provider,
          status: "active",
          keyStatus: "ok",
        },
      ],
      initialValue: storedFor(connectorId),
    });

    expect(html.match(new RegExp(`data-provider="${provider}"`, "g"))).toHaveLength(2);
    expect(html).not.toContain('data-provider="unknown"');
  });

  it("shows the provider logo in a fallback editor for its own connector", () => {
    const connectorId = "00000000-0000-4000-8000-000000000011";
    const html = renderWith({
      connectors: [
        CONNECTORS[0]!,
        {
          id: connectorId,
          name: "Claude",
          provider: "anthropic",
          status: "active",
          keyStatus: "ok",
        },
      ],
      initialValue: JSON.stringify({
        primary: {
          connector_id: CONNECTOR,
          model: "glm-5.3-flash",
          input_price_micros_per_mtok: 100_000,
          output_price_micros_per_mtok: 400_000,
          max_input_tokens: 128_000,
          max_output_tokens: 16_000,
        },
        fallbacks: [
          {
            connector_id: connectorId,
            model: "claude-sonnet-4",
            input_price_micros_per_mtok: 3_000_000,
            output_price_micros_per_mtok: 15_000_000,
            max_input_tokens: 200_000,
            max_output_tokens: 64_000,
          },
        ],
      }),
    });

    expect(html.match(/data-provider="opencode_console"/g)).toHaveLength(2);
    expect(html.match(/data-provider="anthropic"/g)).toHaveLength(2);
  });

  it("keeps the select layout and a neutral logo when no connector is chosen or the provider is unknown", () => {
    const empty = renderWith({ initialValue: "null" });
    expect(empty.match(/<select\b/g)).toHaveLength(2);
    expect(empty).toContain(
      'class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground"',
    );
    expect(empty.match(/data-provider="unknown"/g)).toHaveLength(2);

    const unknownId = "00000000-0000-4000-8000-000000000012";
    const unknown = renderWith({
      connectors: [
        {
          id: unknownId,
          name: "Mystery",
          provider: "mystery_provider",
          status: "active",
          keyStatus: "ok",
        },
      ],
      initialValue: storedFor(unknownId),
    });
    expect(unknown.match(/data-provider="unknown"/g)).toHaveLength(2);
    expect(unknown.match(/class="pointer-events-none absolute inset-y-0 right-3 flex items-center/g)).toHaveLength(2);
  });

  it("renders the custom control from the generic module settings form for finances.ai", () => {
    const items: ModuleSettingItem[] = [
      {
        key: "finances.ai",
        label: "AI connector and model",
        help: "Connector and model used for scanned statements.",
        isSecret: false,
        type: "json",
        value: STORED,
      },
    ];
    const html = renderToStaticMarkup(
      <ModuleSettingsForm
        moduleKey="finances"
        items={items}
        messages={{}}
        labels={{ save: "Save changes", saved: "Changes saved.", failed: "Save failed" }}
        aiConnectors={CONNECTORS}
      />,
    );

    expect(html).toContain("Primary connector and model");
    expect(html).toContain('href="/panel/settings/ai"');
    // Not the raw JSON textarea used by a generic json setting.
    expect(html).not.toContain("<textarea");
  });

  it("explains the empty connector state and still links to Settings → AI", () => {
    const html = renderToStaticMarkup(
      <FinancesAiSetting
        moduleKey="finances"
        settingKey="finances.ai"
        initialValue="null"
        connectors={[]}
        label="AI connector and model"
        help={null}
        messages={{}}
      />,
    );

    expect(html).toContain("No connectors yet. Create one in Settings → AI first.");
    expect(html).toContain('href="/panel/settings/ai"');
  });
});
