import { describe, expect, it } from "vitest";
import {
  archiveAiConnector,
  createAiConnector,
  restoreAiConnector,
  testAiConnector,
  updateAiConnector,
} from "./ai-connector-mutations";

const CONNECTOR = {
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
  monthlyCapMicros: null,
  billingCurrency: "EUR",
  zeroRetentionConfirmedAt: null,
  zeroRetentionConfirmedBy: null,
  sortOrder: 0,
  archivedAt: null,
  createdBy: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("AI connector mutations", () => {
  it("creates through the settings route and never expects a key back", async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      return jsonResponse(201, { connector: CONNECTOR });
    }) as typeof fetch;

    const result = await createAiConnector(
      {
        name: "OpenAI",
        provider: "openai",
        model: "gpt-5",
        api_key: "sk-test-1234",
        input_price_micros_per_mtok: 0,
        output_price_micros_per_mtok: 0,
        zero_retention_confirmed: true,
      },
      fetcher,
    );

    expect(result).toEqual({ ok: true, connector: CONNECTOR });
    expect(seen[0]?.url).toBe("/api/v1/settings/ai/connectors");
    expect(seen[0]?.init?.method).toBe("POST");
    expect(JSON.parse(String(seen[0]?.init?.body))).toMatchObject({ api_key: "sk-test-1234" });
  });

  it("updates, restores and tests the connector by id", async () => {
    const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method,
        ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) } : {}),
      });
      if (url.endsWith("/test")) {
        return jsonResponse(200, {
          connector: { ...CONNECTOR, lastTestOk: true },
          test: { ok: true, error: null, model: "gpt-5" },
        });
      }
      return jsonResponse(200, { connector: CONNECTOR });
    }) as typeof fetch;

    await updateAiConnector(CONNECTOR.id, { model: "gpt-5.1" }, fetcher);
    await restoreAiConnector(CONNECTOR.id, fetcher);
    const tested = await testAiConnector(CONNECTOR.id, fetcher);

    expect(calls[0]).toEqual({
      url: `/api/v1/settings/ai/connectors/${CONNECTOR.id}`,
      method: "PATCH",
      body: { model: "gpt-5.1" },
    });
    expect(calls[1]).toEqual({
      url: `/api/v1/settings/ai/connectors/${CONNECTOR.id}`,
      method: "PATCH",
      body: { archived: false },
    });
    expect(calls[2]).toEqual({
      url: `/api/v1/settings/ai/connectors/${CONNECTOR.id}/test`,
      method: "POST",
    });
    expect(tested).toMatchObject({ ok: true, test: { ok: true, error: null, model: "gpt-5" } });
  });

  it("archives with DELETE and reports whether the connector is in use", async () => {
    const fetcher = (async (url: string, init?: RequestInit) => {
      expect(url).toBe(`/api/v1/settings/ai/connectors/${CONNECTOR.id}`);
      expect(init?.method).toBe("DELETE");
      return jsonResponse(200, {
        connector: { ...CONNECTOR, archivedAt: "2026-12-14T10:00:00.000Z" },
        archived: true,
        inUse: true,
        references: { primary: false, fallbacks: [CONNECTOR.id] },
      });
    }) as typeof fetch;

    const result = await archiveAiConnector(CONNECTOR.id, fetcher);

    expect(result).toMatchObject({
      ok: true,
      archived: true,
      inUse: true,
      references: { primary: false, fallbacks: [CONNECTOR.id] },
    });
  });

  it("keeps the public error details such as name_taken", async () => {
    const fetcher = (async () =>
      jsonResponse(409, {
        error: {
          code: "conflict",
          message: "State conflict",
          request_id: "req-1",
          details: { reason: "name_taken" },
        },
      })) as typeof fetch;

    const result = await updateAiConnector(CONNECTOR.id, { name: "Dup" }, fetcher);

    expect(result).toMatchObject({
      ok: false,
      code: "conflict",
      requestId: "req-1",
      details: { reason: "name_taken" },
    });
  });
});
