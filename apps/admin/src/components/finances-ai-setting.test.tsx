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

import { FinancesAiSetting } from "./finances-ai-setting";

const CONNECTOR = "00000000-0000-4000-8000-000000000001";
const FALLBACK = "00000000-0000-4000-8000-000000000002";
const CONNECTORS = [
  {
    id: CONNECTOR,
    name: "OpenCode Console",
    provider: "opencode_console",
    status: "active" as const,
    keyStatus: "ok" as const,
  },
  {
    id: FALLBACK,
    name: "OpenAI",
    provider: "openai",
    status: "active" as const,
    keyStatus: "ok" as const,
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

function render() {
  return renderToStaticMarkup(
    <FinancesAiSetting
      moduleKey="finances"
      settingKey="finances.ai"
      initialValue={STORED}
      connectors={CONNECTORS}
      label="AI connector and model"
      help="Connector and model used for scanned statements."
      messages={{}}
    />,
  );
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
