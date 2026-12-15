import { describe, expect, it } from "vitest";
import { loadAiConnectorModels } from "./ai-connector-mutations";

const ID = "00000000-0000-4000-8000-000000000001";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("loadAiConnectorModels", () => {
  it("loads the normalized model catalogue through the connector route", async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return jsonResponse(200, {
        provider: "openai",
        source: "provider",
        models: [
          {
            model: "gpt-5-nano",
            label: "GPT-5 Nano",
            input_price_micros_per_mtok: 50_000,
            output_price_micros_per_mtok: 400_000,
            max_input_tokens: 400_000,
            max_output_tokens: 128_000,
            recommended: true,
          },
          { model: "custom-model" },
        ],
      });
    }) as typeof fetch;

    const result = await loadAiConnectorModels(ID, fetcher);

    expect(calls).toEqual([`/api/v1/settings/ai/connectors/${ID}/models`]);
    expect(result).toEqual({
      ok: true,
      catalog: {
        provider: "openai",
        source: "provider",
        models: [
          {
            model: "gpt-5-nano",
            label: "GPT-5 Nano",
            input_price_micros_per_mtok: 50_000,
            output_price_micros_per_mtok: 400_000,
            max_input_tokens: 400_000,
            max_output_tokens: 128_000,
            recommended: true,
          },
          { model: "custom-model" },
        ],
      },
    });
  });

  it("returns the curated fallback catalogue and surfaces route failures", async () => {
    const fallbackFetcher = (async () =>
      jsonResponse(200, {
        provider: "gemini",
        source: "curated",
        models: [{ model: "gemini-2.5-flash-lite", recommended: true }],
      })) as typeof fetch;
    const fallback = await loadAiConnectorModels(ID, fallbackFetcher);
    expect(fallback).toMatchObject({
      ok: true,
      catalog: { provider: "gemini", source: "curated", models: [{ model: "gemini-2.5-flash-lite" }] },
    });

    const failingFetcher = (async () =>
      jsonResponse(409, {
        error: {
          code: "conflict",
          message: "Conflict",
          request_id: "req-1",
          details: { reason: "ai_key_unavailable" },
        },
      })) as typeof fetch;
    const failed = await loadAiConnectorModels(ID, failingFetcher);
    expect(failed).toMatchObject({
      ok: false,
      code: "conflict",
      details: { reason: "ai_key_unavailable" },
    });
  });
});
