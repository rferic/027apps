import { describe, expect, it, vi } from "vitest";
import {
  failureOf,
  requestConfirmImport,
  requestExtractStatement,
  requestMovementCorrection,
} from "./finanzas-client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Finanzas browser client", () => {
  it("uploads the statement as multipart to the extract route", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { review_token: "v1.a.b", rows: [] }));
    const file = new File(["date;concept"], "extracto.csv", { type: "text/csv" });
    const result = await requestExtractStatement(
      { accountId: "a1", bankAccountId: "b1", file },
      fetchMock,
    );
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/extract");
    expect(init.method).toBe("POST");
    const form = init.body as FormData;
    expect(form.get("account_id")).toBe("a1");
    expect(form.get("bank_account_id")).toBe("b1");
    expect(form.get("file")).toBeInstanceOf(File);
  });

  it("confirms with Idempotency-Key and reports the error reason on failure", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(409, {
        error: {
          code: "conflict",
          message: "State conflict",
          request_id: "req-9",
          details: { reason: "review_expired" },
        },
      }),
    );
    const result = await requestConfirmImport(
      { review_token: "v1.a.b", rows: [] },
      "idem-1",
      fetchMock,
    );
    expect(result).toEqual({
      ok: false,
      failure: {
        code: "conflict",
        reason: "review_expired",
        requestId: "req-9",
        details: { reason: "review_expired" },
      },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/imports");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("idem-1");
  });

  it("patches a confirmed movement with a fresh key and unwraps it", async () => {
    const movement = { id: "m1", category_key: "vehicle.fuel" };
    const fetchMock = vi.fn(async () => jsonResponse(200, { movement }));
    const result = await requestMovementCorrection(
      "m1",
      { category_key: "vehicle.fuel", envelope_id: null },
      "idem-2",
      fetchMock,
    );
    expect(result).toEqual({ ok: true, value: movement });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/movements/m1");
    expect(init.method).toBe("PATCH");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("idem-2");
    expect(JSON.parse(String(init.body))).toEqual({
      category_key: "vehicle.fuel",
      envelope_id: null,
    });
  });

  it("turns a transport failure into a network failure and parses absent envelopes", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("offline");
    });
    const result = await requestConfirmImport(
      { review_token: "v1.a.b", rows: [] },
      "idem-3",
      fetchMock,
    );
    expect(result).toEqual({
      ok: false,
      failure: { code: "network", reason: null, requestId: null },
    });
    expect(failureOf(404, undefined)).toMatchObject({ code: "not_found", reason: null });
    expect(failureOf(500, {})).toMatchObject({ code: "internal" });
  });
});
