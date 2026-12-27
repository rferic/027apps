import { describe, expect, it, vi } from "vitest";
import { clearProviderToken, saveProviderToken } from "./provider-credentials";

const VIEW = {
  provider: "vercel",
  writable: true,
  credentials: { suffix: "1234", updatedAt: "2026-12-25T12:00:00.000Z", updatedByName: "Owner" },
  state: "ok",
  readAt: "2026-12-26T10:00:00.000Z",
  currency: "USD",
  charges: [{ date: "2026-12-25", amountMicros: 1_250_000 }],
  metrics: [{ key: "function_invocations", value: 3, unit: "count" }],
  errorCode: null,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("provider credential mutations", () => {
  it("sends the token in the PUT body and returns the sanitized view", async () => {
    const fetcher = vi.fn(async () =>
      json({ provider: { ...VIEW, token: "should-not-survive" } }),
    ) as unknown as typeof fetch;

    const result = await saveProviderToken("secret-token-1234", fetcher);

    expect(fetcher).toHaveBeenCalledWith("/api/v1/settings/provider/credentials", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "secret-token-1234" }),
    });
    expect(result).toEqual({ ok: true, view: VIEW });
    expect(JSON.stringify(result)).not.toContain("should-not-survive");
  });

  it("clears credentials with DELETE and no body", async () => {
    const fetcher = vi.fn(async () =>
      json({ provider: { ...VIEW, state: "unconfigured", credentials: null, charges: [], metrics: [], readAt: null } }),
    ) as unknown as typeof fetch;

    const result = await clearProviderToken(fetcher);

    expect(fetcher).toHaveBeenCalledWith("/api/v1/settings/provider/credentials", {
      method: "DELETE",
      credentials: "same-origin",
    });
    expect(result.ok).toBe(true);
  });

  it("maps an API error envelope to a failure without inventing a view", async () => {
    const fetcher = vi.fn(async () =>
      json(
        {
          error: {
            code: "validation_failed",
            message: "Validation failed",
            request_id: "req-1",
            details: { reason: "token_rejected" },
          },
        },
        400,
      ),
    ) as unknown as typeof fetch;

    const result = await saveProviderToken("bad-token", fetcher);

    expect(result).toMatchObject({
      ok: false,
      code: "validation_failed",
      requestId: "req-1",
      details: { reason: "token_rejected" },
    });
  });

  it("treats a 2xx without a valid provider view as a failure", async () => {
    const fetcher = vi.fn(async () => new Response("<html>proxy</html>", { status: 200 })) as unknown as typeof fetch;

    await expect(clearProviderToken(fetcher)).resolves.toEqual({ ok: false });
  });
});
