import { describe, expect, it, vi } from "vitest";
import { VERCEL_METRIC_DEFINITIONS, createVercelAdapter } from "./vercel.js";

const TOKEN = "vercel_readonly_token_abcdef1234";
const NOW = new Date("2026-12-26T10:00:00.000Z");

interface Call {
  url: URL;
  init: RequestInit | undefined;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "application/jsonl" } });
}

function metricResponse(value: number): Response {
  return jsonResponse({
    metric: { slug: "function_invocations", title: "Function Invocations" },
    results: { format: "timeseries", totalValue: value, times: [], views: {} },
  });
}

/** Real Hobby response of GET /v1/billing/charges. */
function costsNotFoundResponse(): Response {
  return jsonResponse(
    { error: { code: "costs_not_found", message: "Costs not found" } },
    404,
  );
}

function chargesLine(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    BilledCost: 1.25,
    BillingCurrency: "USD",
    ChargePeriodStart: "2026-12-25T08:00:00.000Z",
    ...overrides,
  });
}

function harness(handler: (call: Call) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
    calls.push({ url, init });
    return handler({ url, init });
  });
  const adapter = createVercelAdapter({
    fetch: fetchImpl as unknown as typeof fetch,
    now: () => NOW,
  });
  return { adapter, calls };
}

describe("Vercel adapter verification", () => {
  it("accepts a token whose billing endpoint answers, sending it only as a bearer header", async () => {
    const { adapter, calls } = harness(() => textResponse(""));

    const result = await adapter.verify(TOKEN);

    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.origin).toBe("https://api.vercel.com");
    expect(calls[0]!.url.pathname).toBe("/v1/billing/charges");
    expect(calls[0]!.url.searchParams.get("from")).toBeTruthy();
    expect(calls[0]!.url.searchParams.get("to")).toBeTruthy();
    expect(calls[0]!.url.toString()).not.toContain(TOKEN);
    expect(calls[0]!.init?.headers).toMatchObject({ authorization: `Bearer ${TOKEN}` });
  });

  it.each([402])("accepts a token whose plan refuses billing with status %i", async (status) => {
    const { adapter } = harness(() => jsonResponse({ error: { code: "payment_required" } }, status));

    await expect(adapter.verify(TOKEN)).resolves.toEqual({ ok: true });
  });

  it("accepts a Hobby token when billing answers 404 costs_not_found", async () => {
    const { adapter } = harness(() => costsNotFoundResponse());

    await expect(adapter.verify(TOKEN)).resolves.toEqual({ ok: true });
  });

  it("accepts a token when billing answers 404 not_found (scope-dependent token)", async () => {
    const { adapter } = harness(() =>
      jsonResponse({ error: { code: "not_found", message: "Not found" } }, 404),
    );

    await expect(adapter.verify(TOKEN)).resolves.toEqual({ ok: true });
  });

  it("reports unavailable when 404 carries another error code", async () => {
    const { adapter } = harness(() =>
      jsonResponse({ error: { code: "project_not_found", message: "Not found" } }, 404),
    );

    await expect(adapter.verify(TOKEN)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it.each([401, 403])("reports invalid credentials on status %i", async (status) => {
    const { adapter } = harness(() => jsonResponse({ error: { code: "forbidden" } }, status));

    await expect(adapter.verify(TOKEN)).resolves.toEqual({
      ok: false,
      reason: "invalid_credentials",
    });
  });

  it("reports unavailable on a server error, timeout or network failure", async () => {
    const serverError = harness(() => jsonResponse({ error: { code: "internal_error" } }, 500));
    const network = harness(() => {
      throw new Error("socket hang up");
    });
    const html = harness(() => new Response("<html>proxy</html>", { status: 200 }));

    await expect(serverError.adapter.verify(TOKEN)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    await expect(network.adapter.verify(TOKEN)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    await expect(html.adapter.verify(TOKEN)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("logs status and provider code on a failed verification without the token or body", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = harness(() =>
        jsonResponse(
          {
            error: {
              code: "bad_request",
              message: `invalid request for ${TOKEN} with sensitive detail`,
            },
          },
          400,
        ),
      );

      await expect(adapter.verify(TOKEN)).resolves.toEqual({
        ok: false,
        reason: "unavailable",
      });

      expect(warn).toHaveBeenCalledTimes(1);
      const logged = warn.mock.calls.map((args) => args.join(" ")).join("\n");
      expect(logged).toContain("provider verify failed");
      expect(logged).toContain("400");
      expect(logged).toContain("bad_request");
      expect(logged).toContain("provider_error_bad_request");
      expect(logged).not.toContain(TOKEN);
      expect(logged).not.toContain("sensitive detail");
    } finally {
      warn.mockRestore();
    }
  });

  it("drops a provider code that carries the token from the failure log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = harness(() =>
        jsonResponse({ error: { code: `leak_${TOKEN}` } }, 400),
      );

      const result = await adapter.verify(TOKEN);

      expect(result).toEqual({ ok: false, reason: "unavailable" });
      const logged = warn.mock.calls.map((args) => args.join(" ")).join("\n");
      expect(logged).toContain("provider_http_400");
      expect(logged).not.toContain(TOKEN);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("Vercel adapter read", () => {
  function readHandler(options: {
    charges?: () => Response;
    metric?: (body: { metric?: string }) => Response;
  }) {
    return ({ url, init }: Call): Response => {
      if (url.pathname === "/v1/billing/charges") {
        return options.charges ? options.charges() : textResponse("");
      }
      if (url.pathname === "/v1/usage-metrics/query") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { metric?: string };
        return options.metric ? options.metric(body) : metricResponse(0);
      }
      return jsonResponse({}, 404);
    };
  }

  it("parses FOCUS JSONL into daily charges summed per day and reads usage metrics", async () => {
    const { adapter, calls } = harness(
      readHandler({
        charges: () =>
          textResponse(
            [
              chargesLine(),
              chargesLine({ BilledCost: "0.75" }),
              chargesLine({ BilledCost: 2.5, ChargePeriodStart: "2026-12-26T08:00:00.000Z" }),
              "",
            ].join("\n"),
          ),
        metric: (body) => metricResponse(body.metric === "function_invocations" ? 12 : 0),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW, rangeDays: 30 });

    expect(result.state).toBe("ok");
    expect(result.currency).toBe("USD");
    expect(result.charges).toEqual([
      { date: "2026-12-25", amountMicros: 2_000_000 },
      { date: "2026-12-26", amountMicros: 2_500_000 },
    ]);
    expect(result.metrics).toEqual([
      { key: "function_invocations", value: 12, unit: "count" },
    ]);
    const chargeCall = calls.find((call) => call.url.pathname === "/v1/billing/charges")!;
    expect(new Date(chargeCall.url.searchParams.get("to")!).getTime()).toBe(
      Date.UTC(2026, 11, 27),
    );
    expect(new Date(chargeCall.url.searchParams.get("from")!).getTime()).toBe(
      Date.UTC(2026, 10, 27),
    );
  });

  it("treats an empty charges body with usage as a plan without billing (Hobby)", async () => {
    const { adapter, calls } = harness(
      readHandler({
        charges: () => textResponse(""),
        metric: (body) => metricResponse(body.metric === "function_invocations" ? 5 : 0),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result.state).toBe("no_billing");
    expect(result.charges).toEqual([]);
    expect(result.metrics).toEqual([{ key: "function_invocations", value: 5, unit: "count" }]);
    // The token never travels in a URL or body.
    for (const call of calls) {
      expect(call.url.toString()).not.toContain(TOKEN);
      expect(String(call.init?.body ?? "")).not.toContain(TOKEN);
    }
  });

  it("treats a 404 costs_not_found as no_billing and keeps the real usage metrics", async () => {
    const { adapter, calls } = harness(
      readHandler({
        charges: () => costsNotFoundResponse(),
        metric: (body) =>
          body.metric === "function_invocations" ? metricResponse(470) : metricResponse(0),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result).toEqual({
      state: "no_billing",
      currency: null,
      charges: [],
      metrics: [{ key: "function_invocations", value: 470, unit: "count" }],
      errorCode: null,
    });
    expect(calls.filter((call) => call.url.pathname === "/v1/usage-metrics/query")).toHaveLength(
      VERCEL_METRIC_DEFINITIONS.length,
    );
  });

  it("treats a 404 not_found as no_billing and keeps the real usage metrics", async () => {
    const { adapter, calls } = harness(
      readHandler({
        charges: () =>
          jsonResponse({ error: { code: "not_found", message: "Not found" } }, 404),
        metric: (body) =>
          body.metric === "function_invocations" ? metricResponse(470) : metricResponse(0),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result).toEqual({
      state: "no_billing",
      currency: null,
      charges: [],
      metrics: [{ key: "function_invocations", value: 470, unit: "count" }],
      errorCode: null,
    });
  });

  it("returns provider_error on a 404 without costs_not_found or not_found and never echoes the body", async () => {
    const body = { error: { code: "project_not_found", message: "sensitive detail" } };
    const otherCode = harness(readHandler({ charges: () => jsonResponse(body, 404) }));
    const html = harness(
      readHandler({ charges: () => new Response("<html>not found</html>", { status: 404 }) }),
    );

    for (const { adapter, calls } of [otherCode, html]) {
      const result = await adapter.read({ token: TOKEN, now: NOW });
      expect(result.state).toBe("provider_error");
      expect(result.charges).toEqual([]);
      expect(JSON.stringify(result)).not.toContain("sensitive detail");
      expect(JSON.stringify(result)).not.toContain("<html>");
      expect(calls.filter((call) => call.url.pathname === "/v1/usage-metrics/query")).toHaveLength(
        0,
      );
    }
  });

  it.each([401, 403])("returns invalid_credentials on status %i", async (status) => {
    const { adapter, calls } = harness(
      readHandler({
        charges: () => jsonResponse({ error: { code: "forbidden" } }, status),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result.state).toBe("invalid_credentials");
    expect(result.errorCode).toBe("provider_unauthorized");
    expect(calls.filter((call) => call.url.pathname === "/v1/usage-metrics/query")).toHaveLength(0);
  });

  it("treats a 402 from billing as no_billing and still reads metrics", async () => {
    const { adapter } = harness(
      readHandler({
        charges: () => jsonResponse({ error: { code: "payment_required" } }, 402),
        metric: (body) => metricResponse(body.metric === "function_invocations" ? 470 : 0),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result.state).toBe("no_billing");
    expect(result.charges).toEqual([]);
    expect(result.metrics).toEqual([{ key: "function_invocations", value: 470, unit: "count" }]);
  });

  it("reports no_data when neither charges nor usage have data in the range", async () => {
    const { adapter } = harness(readHandler({ charges: () => textResponse("") }));

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result).toEqual({
      state: "no_data",
      currency: null,
      charges: [],
      metrics: [],
      errorCode: null,
    });
  });

  it("returns provider_error on 5xx, malformed JSONL or a network failure", async () => {
    const serverError = harness(
      readHandler({ charges: () => jsonResponse({ error: { code: "internal_error" } }, 503) }),
    );
    const malformed = harness(readHandler({ charges: () => textResponse("not-json\n") }));
    const network = harness(() => {
      throw new Error("timeout");
    });

    for (const { adapter } of [serverError, malformed, network]) {
      const result = await adapter.read({ token: TOKEN, now: NOW });
      expect(result.state).toBe("provider_error");
      expect(result.charges).toEqual([]);
      expect(result.errorCode).toMatch(/^provider_/);
    }
  });

  it("still shows charges when the usage metrics call is not available", async () => {
    const { adapter } = harness(
      readHandler({
        charges: () => textResponse(chargesLine()),
        metric: () => jsonResponse({ error: { code: "payment_required" } }, 402),
      }),
    );

    const result = await adapter.read({ token: TOKEN, now: NOW });

    expect(result.state).toBe("ok");
    expect(result.charges).toHaveLength(1);
    expect(result.metrics).toEqual([]);
  });

  it("caps the requested range at one year", async () => {
    const { adapter, calls } = harness(readHandler({ charges: () => textResponse("") }));

    await adapter.read({ token: TOKEN, now: NOW, rangeDays: 400 });

    const chargeCall = calls.find((call) => call.url.pathname === "/v1/billing/charges")!;
    const from = new Date(chargeCall.url.searchParams.get("from")!).getTime();
    const to = new Date(chargeCall.url.searchParams.get("to")!).getTime();
    expect(to - from).toBeLessThanOrEqual(366 * 86_400_000);
  });
});
