import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/panel/settings/provider",
}));

import type { ProviderConsumptionView } from "@027apps/core/provider/usage.js";
import { ProviderConsumptionPanel } from "./provider-consumption-panel";

const NOW = "2026-12-26T10:00:00.000Z";

function view(overrides: Partial<ProviderConsumptionView> = {}): ProviderConsumptionView {
  return {
    provider: "vercel",
    writable: true,
    credentials: null,
    state: "unconfigured",
    readAt: null,
    currency: null,
    charges: [],
    metrics: [],
    errorCode: null,
    ...overrides,
  };
}

function render(input: ProviderConsumptionView, overrides: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    <ProviderConsumptionPanel
      view={input}
      locale="en"
      timeZone="UTC"
      today="2026-12-26"
      now={NOW}
      messages={{}}
      {...overrides}
    />,
  );
}

describe("ProviderConsumptionPanel states", () => {
  it("asks to configure credentials when there are none and shows three surface cards", () => {
    const html = render(view());

    expect(html).toContain('data-provider="vercel"');
    expect(html).toContain('data-state="unconfigured"');
    expect(html).toContain("No credentials yet");
    expect(html).toContain("Add a read-only Vercel token");
    expect(html).toContain('data-section="status"');
    expect(html).toContain('data-section="credentials"');
    expect(html).toContain('data-section="charts"');
    expect((html.match(/rounded-card/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((html.match(/bg-surface/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('type="password"');
    expect(html).not.toContain('data-chart="charges"');
  });

  it("shows Hobby without billing and puts usage metrics instead of a zero euro chart", () => {
    const html = render(
      view({
        state: "no_billing",
        readAt: "2026-12-26T09:30:00.000Z",
        credentials: {
          suffix: "1234",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
        metrics: [{ key: "function_invocations", value: 12, unit: "count" }],
      }),
    );

    expect(html).toContain('data-state="no_billing"');
    expect(html).toContain("Hobby");
    expect(html).toContain("Showing usage instead of a billing chart");
    expect(html).toContain('data-metric="function_invocations"');
    expect(html).toContain("Function invocations");
    expect(html).toContain("12");
    expect(html).not.toContain('data-chart="charges"');
    expect(html).not.toContain('data-kpi="today"');
  });

  it("renders daily charges and today's consumption when the provider has billing data", () => {
    const html = render(
      view({
        state: "ok",
        readAt: "2026-12-26T09:30:00.000Z",
        currency: "USD",
        charges: [
          { date: "2026-12-25", amountMicros: 1_250_000 },
          { date: "2026-12-26", amountMicros: 2_500_000 },
        ],
        metrics: [{ key: "function_invocations", value: 3, unit: "count" }],
        credentials: {
          suffix: "1234",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: null,
        },
      }),
    );

    expect(html).toContain('data-state="ok"');
    expect(html).toContain('data-chart="charges"');
    expect(html).toContain('data-kpi="today"');
    expect(html).toContain("$2.50");
    expect(html).toContain('data-bar="2026-12-25"');
    expect(html).toContain('data-bar="2026-12-26"');
    expect(html).toContain("Last read 30 min ago");
  });

  it("reports no data in the range distinctly from Hobby", () => {
    const html = render(
      view({
        state: "no_data",
        readAt: "2026-12-26T09:55:00.000Z",
        credentials: {
          suffix: "1234",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
      }),
    );

    expect(html).toContain('data-state="no_data"');
    expect(html).toContain("no charges or usage in this range");
    expect(html).toContain("No charges or usage in this range to chart");
    expect(html).not.toContain("Showing usage instead of a billing chart");
    expect(html).not.toContain('data-chart="charges"');
  });

  it("reports invalid credentials differently when the token was rejected or cannot be decrypted", () => {
    const rejected = render(
      view({
        state: "invalid_credentials",
        errorCode: "provider_unauthorized",
        credentials: {
          suffix: "1234",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
      }),
    );
    const unreadable = render(
      view({
        state: "invalid_credentials",
        errorCode: "unreadable",
        credentials: {
          suffix: "1234",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
      }),
    );

    expect(rejected).toContain('data-state="invalid_credentials"');
    expect(rejected).toContain("rejected the credentials");
    expect(unreadable).toContain("stored credentials can");
    expect(unreadable).toContain("decrypted");
  });

  it("reports a provider error with a retry hint", () => {
    const html = render(
      view({
        state: "provider_error",
        errorCode: "provider_unavailable",
        credentials: {
          suffix: "1234",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
      }),
    );

    expect(html).toContain('data-state="provider_error"');
    expect(html).toContain("did not answer correctly");
    expect(html).not.toContain('data-chart="charges"');
  });
});

describe("ProviderConsumptionPanel credentials", () => {
  it("shows only the suffix, save date and actor, never the token", () => {
    const html = render(
      view({
        state: "ok",
        readAt: NOW,
        credentials: {
          suffix: "9876",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
      }),
    );

    expect(html).toContain("9876");
    expect(html).toContain("Saved Dec 25, 2026 by Owner");
    expect(html).toContain("Token ends with 9876");
    expect(html).toContain("Remove credentials");
    expect(html).not.toContain("9876-");
  });

  it("disables writes and explains the missing key when PROVIDER_TOKEN_KEY is unavailable", () => {
    const html = render(
      view({
        writable: false,
        credentials: {
          suffix: "9876",
          updatedAt: "2026-12-25T12:00:00.000Z",
          updatedByName: "Owner",
        },
      }),
    );

    expect(html).toContain("PROVIDER_TOKEN_KEY is not configured");
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save token<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Remove credentials<\/button>/);
  });

  it("shows usage metrics with translated labels for every known metric", () => {
    const html = render(
      view({
        state: "no_billing",
        readAt: NOW,
        metrics: [
          { key: "function_invocations", value: 12, unit: "count" },
          { key: "fluid_duration", value: 1.5, unit: "gb_hours" },
          { key: "fluid_cpu_duration", value: 0.25, unit: "hours" },
          { key: "edge_requests", value: 1000, unit: "count" },
          { key: "fast_data_transfer", value: 2, unit: "gb" },
          { key: "fast_origin_transfer", value: 3, unit: "gb" },
        ],
      }),
    );

    expect(html).toContain("Function invocations");
    expect(html).toContain("Provisioned memory (GB-hours)");
    expect(html).toContain("Active CPU (hours)");
    expect(html).toContain("Edge requests");
    expect(html).toContain("Fast data transfer (GB)");
    expect(html).toContain("Fast origin transfer (GB)");
    expect(html).toContain("1,000");
  });
});
