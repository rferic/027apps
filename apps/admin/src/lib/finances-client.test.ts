import { describe, expect, it, vi } from "vitest";
import { resetConfirmationMatches, resetSuccessNotice } from "./finances-reset";
import {
  failureOf,
  requestConfirmImport,
  requestAddBankAccount,
  requestDeleteBudget,
  requestListBudgets,
  requestUpsertBudget,
  requestCreateAccount,
  requestExtractStatement,
  requestSetBankAccountReminder,
  requestMovementCorrection,
  requestResetAccountData,
  requestClearRecurringStatus,
  requestListRecurring,
  requestSetConceptVariable,
  requestSetRecurringStatus,
  requestUpdateRule,
} from "./finances-client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Finances browser client", () => {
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

  it("sends idempotency keys on account and rule writes and unwraps the answers", async () => {
    const account = { id: "a1", name: "Familia", bank_accounts: [] };
    const createFetch = vi.fn(async () => jsonResponse(201, { account }));
    await expect(
      requestCreateAccount({ name: "Familia", base_currency: "EUR" }, "idem-a", createFetch),
    ).resolves.toEqual({ ok: true, value: account });
    const [createUrl, createInit] = createFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(createUrl).toBe("/api/v1/finances/accounts");
    expect((createInit.headers as Record<string, string>)["idempotency-key"]).toBe("idem-a");
    expect(JSON.parse(String(createInit.body))).toEqual({ name: "Familia", base_currency: "EUR" });

    const ownerFetch = vi.fn(async () => jsonResponse(201, { account }));
    await requestCreateAccount(
      { name: "Familia", base_currency: "EUR", owner_email: "ana@example.com" },
      "idem-owner",
      ownerFetch,
    );
    const [, ownerInit] = ownerFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(ownerInit.body))).toEqual({
      name: "Familia",
      base_currency: "EUR",
      owner_email: "ana@example.com",
    });

    const bank = { id: "b1", account_id: "a1", name: "Nómina" };
    const bankFetch = vi.fn(async () => jsonResponse(201, { bank_account: bank }));
    await expect(
      requestAddBankAccount("a1", { name: "Nómina", kind: "checking" }, "idem-b", bankFetch),
    ).resolves.toEqual({ ok: true, value: bank });
    expect((bankFetch.mock.calls[0] as unknown as [string])[0]).toBe(
      "/api/v1/finances/accounts/a1/bank-accounts",
    );

    const rule = { id: "r1", active: false };
    const ruleFetch = vi.fn(async () => jsonResponse(200, { rule }));
    await expect(
      requestUpdateRule("r1", { active: false }, "idem-r", ruleFetch),
    ).resolves.toEqual({ ok: true, value: rule });
    expect((ruleFetch.mock.calls[0] as unknown as [string])[0]).toBe("/api/v1/finances/rules/r1");
  });

  it("toggles a bank account's reminder with a PATCH and its boolean body", async () => {
    const bank = {
      id: "b1",
      account_id: "a1",
      name: "Nómina",
      institution: null,
      kind: "checking",
      currency: "EUR",
      iban_last4: null,
      statement_reminder_enabled: false,
      archived_at: null,
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-01T10:00:00.000Z",
    };
    const fetchMock = vi.fn(async () => jsonResponse(200, { bank_account: bank }));
    await expect(
      requestSetBankAccountReminder("a1", "b1", false, fetchMock),
    ).resolves.toEqual({ ok: true, value: bank });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/accounts/a1/bank-accounts/b1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ statement_reminder_enabled: false });
  });

  it("toggles a concept through the concepts endpoint", async () => {
    const concept = { id: "c1", pattern: "bizum", category_variable: false };
    const fetchMock = vi.fn(async () => jsonResponse(200, { concept }));
    await expect(requestSetConceptVariable("c1", false, fetchMock)).resolves.toEqual({
      ok: true,
      value: concept,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/concepts/c1");
    expect(JSON.parse(String(init.body))).toEqual({ category_variable: false });
  });

  it("requests a group reset with the exact confirmation name and idempotency key", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, { account_id: "a1", deleted: { movements: 38, imports: 3 } }),
    );
    const result = await requestResetAccountData("a1", "Familia", "idem-reset", fetchMock);
    expect(result).toEqual({
      ok: true,
      value: { account_id: "a1", deleted: { movements: 38, imports: 3 } },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/accounts/a1/reset");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("idem-reset");
    expect(JSON.parse(String(init.body))).toEqual({ confirm_name: "Familia" });

    const mismatch = vi.fn(async () =>
      jsonResponse(400, {
        error: { code: "validation_failed", details: { reason: "confirmation_mismatch" } },
      }),
    );
    const failed = await requestResetAccountData("a1", "Casa", "idem-reset-2", mismatch);
    expect(failed).toEqual({
      ok: false,
      failure: {
        code: "validation_failed",
        reason: "confirmation_mismatch",
        requestId: null,
        details: { reason: "confirmation_mismatch" },
      },
    });
  });

  it("matches the reset confirmation on the trimmed name and fills count templates", () => {
    expect(resetConfirmationMatches("Familia", "Familia")).toBe(true);
    expect(resetConfirmationMatches("Familia", "  Familia ")).toBe(true);
    expect(resetConfirmationMatches("Familia", "familia")).toBe(false);
    expect(resetConfirmationMatches("Familia", "Casa")).toBe(false);
    expect(resetConfirmationMatches("", "")).toBe(false);
    expect(
      resetSuccessNotice("Cleared: {movements} movements and {imports} imports deleted.", {
        movements: 38,
        imports: 3,
      }),
    ).toBe("Cleared: 38 movements and 3 imports deleted.");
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

  it("lists, upserts and deletes monthly budgets through the API", async () => {
    const listFetch = vi.fn(async (url: string) => {
      expect(url).toBe("/api/v1/finances/budgets?account_id=a1&month=2026-12");
      return jsonResponse(200, {
        account_id: "a1",
        currency: "EUR",
        month: "2026-12",
        budgets: [
          {
            group_key: "food",
            month: "2026-12",
            amount_minor: 50000,
            spent_minor: 42500,
            remaining_minor: 7500,
            percent: 85,
            status: "warning",
          },
        ],
      });
    });
    const listed = await requestListBudgets("a1", "2026-12", listFetch);
    expect(listed.ok && listed.value.budgets[0]?.status).toBe("warning");

    const upsertFetch = vi.fn(async () =>
      jsonResponse(200, {
        budget: {
          account_id: "a1",
          group_key: "food",
          amount_minor: 50000,
          created_by: "u1",
          updated_by: "u1",
          created_at: "2026-12-01T10:00:00.000Z",
          updated_at: "2026-12-01T10:00:00.000Z",
        },
      }),
    );
    const saved = await requestUpsertBudget("a1", "food", 50000, upsertFetch);
    expect(saved.ok && saved.value.group_key).toBe("food");
    const [upsertUrl, upsertInit] = upsertFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(upsertUrl).toBe("/api/v1/finances/budgets/food?account_id=a1");
    expect(upsertInit.method).toBe("PUT");
    expect(JSON.parse(String(upsertInit.body))).toEqual({ amount_minor: 50000 });

    const deleteFetch = vi.fn(async () => new Response(null, { status: 204 }));
    const removed = await requestDeleteBudget("a1", "food", deleteFetch);
    expect(removed).toEqual({ ok: true, value: undefined });
    const [deleteUrl, deleteInit] = deleteFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(deleteUrl).toBe("/api/v1/finances/budgets/food?account_id=a1");
    expect(deleteInit.method).toBe("DELETE");
  });
});

describe("Finances recurring client", () => {
  it("lists recurring series, optionally including muted ones", async () => {
    const view = {
      account_id: "a1",
      currency: "EUR",
      monthly_total_minor: 1299,
      annual_total_minor: 15588,
      series: [
        {
          series_key: "netflix",
          label: "NETFLIX.COM",
          category_key: "leisure.subscriptions",
          group_key: "leisure",
          source: "detected",
          status: "detected",
          confirmed: false,
          muted: false,
          frequency: "monthly",
          typical_interval_days: 30,
          occurrence_count: 3,
          first_seen_on: "2026-09-15",
          last_seen_on: "2026-11-15",
          next_estimated_on: "2026-12-15",
          last_amount_minor: 1299,
          average_amount_minor: 1299,
          monthly_cost_minor: 1299,
          annual_cost_minor: 15588,
          price_changed: false,
          price_trend: "stable",
        },
      ],
    };
    const fetchMock = vi.fn(async () => jsonResponse(200, view));
    const result = await requestListRecurring("a1", false, fetchMock);
    expect(result).toEqual({ ok: true, value: view });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      "/api/v1/finances/recurring?account_id=a1",
    );

    const mutedFetch = vi.fn(async () => jsonResponse(200, view));
    await requestListRecurring("a1", true, mutedFetch);
    expect((mutedFetch.mock.calls[0] as unknown as [string])[0]).toBe(
      "/api/v1/finances/recurring?account_id=a1&include_muted=true",
    );
  });

  it("confirms or mutes a series with an encoded path key and restores with DELETE", async () => {
    const override = {
      account_id: "a1",
      series_key: "seguro coche",
      status: "confirmed",
      updated_by: "u1",
      created_at: "2026-12-17T10:00:00.000Z",
      updated_at: "2026-12-17T10:00:00.000Z",
    };
    const putFetch = vi.fn(async () => jsonResponse(200, { override }));
    const saved = await requestSetRecurringStatus("a1", "seguro coche", "confirmed", putFetch);
    expect(saved).toEqual({ ok: true, value: override });
    const [putUrl, putInit] = putFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(putUrl).toBe("/api/v1/finances/recurring/seguro%20coche?account_id=a1");
    expect(putInit.method).toBe("PUT");
    expect(JSON.parse(String(putInit.body))).toEqual({ status: "confirmed" });

    const deleteFetch = vi.fn(async () => new Response(null, { status: 204 }));
    const restored = await requestClearRecurringStatus("a1", "seguro coche", deleteFetch);
    expect(restored).toEqual({ ok: true, value: undefined });
    const [deleteUrl, deleteInit] = deleteFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(deleteUrl).toBe("/api/v1/finances/recurring/seguro%20coche?account_id=a1");
    expect(deleteInit.method).toBe("DELETE");
  });

  it("maps forbidden and invalid series failures", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(403, {
        error: { code: "forbidden", message: "Forbidden", request_id: "req-1" },
      }),
    );
    const result = await requestSetRecurringStatus("a1", "netflix", "muted", fetchMock);
    expect(result).toEqual({
      ok: false,
      failure: { code: "forbidden", reason: null, requestId: "req-1" },
    });
  });
});
