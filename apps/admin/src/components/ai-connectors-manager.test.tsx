import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/panel/settings/ai",
}));

import { ConnectorForm } from "./ai-connector-form";
import {
  AiConnectorsManager,
  type AiConnectorManagerRow,
} from "./ai-connectors-manager";

function connector(overrides: Partial<AiConnectorManagerRow> = {}): AiConnectorManagerRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "OpenAI",
    provider: "openai",
    model: "gpt-5",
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
    referenced: true,
    referencedAsPrimary: false,
    ...overrides,
  };
}

describe("AiConnectorsManager", () => {
  it("lists active connectors with logo, status, masked key, spend and actions", () => {
    const html = renderToStaticMarkup(
      <AiConnectorsManager
        connectors={[
          connector({
            status: "no_balance",
            statusChangedAt: "2026-12-10T10:00:00.000Z",
            keyStatus: "unreadable",
            lastTestAt: "2026-12-09T10:00:00.000Z",
            lastTestOk: false,
            lastTestError: "unauthorized",
          }),
        ]}
        locale="en"
        timeZone="UTC"
        messages={{}}
      />,
    );

    expect(html).toContain('data-provider="openai"');
    expect(html).toContain("OpenAI");
    expect(html).toContain("gpt-5");
    expect(html).toContain("····wxyz");
    expect(html).toContain("No balance");
    expect(html).toContain("Since");
    expect(html).toContain("Dec 10, 2026");
    expect(html).toContain("Key unreadable");
    expect(html).toContain("Last test failed");
    expect(html).toContain("unauthorized");
    expect(html).toContain("In use");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="60"');
    expect(html).toContain("Test");
    expect(html).toContain("Edit");
    expect(html).toContain("Archive");
    expect(html).not.toContain(">Delete<");
  });

  it("lists archived connectors separately with a restore action", () => {
    const html = renderToStaticMarkup(
      <AiConnectorsManager
        connectors={[
          connector(),
          connector({
            id: "00000000-0000-4000-8000-000000000002",
            name: "Gemini",
            provider: "gemini",
            archivedAt: "2026-12-12T10:00:00.000Z",
          }),
        ]}
        locale="en"
        timeZone="UTC"
        messages={{}}
      />,
    );

    expect(html).toContain("Archived connectors");
    expect(html).toContain("Archived on");
    expect(html).toContain("Dec 12, 2026");
    expect(html).toContain('data-provider="gemini"');
    expect(html).toContain("Restore");
    expect(html).toContain("archiving is the delete");
  });

  it("shows an empty state when there are no active connectors", () => {
    const html = renderToStaticMarkup(
      <AiConnectorsManager connectors={[]} locale="en" timeZone="UTC" messages={{}} />,
    );

    expect(html).toContain("No active connectors yet. Create one so modules can use AI.");
    expect(html).toContain("New connector");
  });
});

describe("ConnectorForm", () => {
  it("offers provider cards, a hidden-by-default advanced section and the provider key link", () => {
    const html = renderToStaticMarkup(
      <ConnectorForm
        mode="create"
        messages={{}}
        onCancel={() => {}}
        onSaved={() => {}}
      />,
    );

    for (const provider of ["OpenAI", "Google Gemini", "Claude (Anthropic)", "OpenRouter", "OpenCode Console"]) {
      expect(html, provider).toContain(provider);
    }
    for (const id of ["openai", "gemini", "anthropic", "openrouter", "opencode_console"]) {
      expect(html, id).toContain(`value="${id}"`);
    }
    expect(html).toContain('type="password"');
    expect(html).toContain("Show");
    expect(html).toContain("Where do I get my key?");
    expect(html).toContain("https://platform.openai.com/api-keys");
    expect(html).toContain("Advanced options");
    expect(html).toContain("<details");
    expect(html).not.toContain("<details open");
    expect(html).toContain("ai-connector-model");
    expect(html).toContain("ai-connector-cap");
    expect(html).toContain("ai-connector-input-price");
    expect(html).toContain("ai-connector-output-price");
    expect(html).toContain("ai-connector-max-input");
    expect(html).toContain("ai-connector-max-output");
    expect(html).toContain("ai-connector-currency");
    // The Core owns these states: the form never offers them as controls.
    expect(html).not.toContain('name="status"');
    expect(html).not.toContain('name="key_status"');
    expect(html).toContain("Create connector");
  });

  it("edits without provider cards and keeps the stored key masked", () => {
    const html = renderToStaticMarkup(
      <ConnectorForm
        mode="edit"
        connector={connector()}
        messages={{}}
        onCancel={() => {}}
        onSaved={() => {}}
      />,
    );

    expect(html).toContain("Edit connector");
    expect(html).toContain("····wxyz");
    expect(html).not.toContain('name="provider"');
    expect(html).toContain("Leave empty to keep the current key");
    expect(html).toContain("Save changes");
    expect(html).not.toContain("apiKeyEncrypted");
  });
});
