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
  extractionProgressTitle,
  requestExtractStatement,
  requestSetBankAccountReminder,
  requestMovementCorrection,
  requestResetAccountData,
  requestClearRecurringStatus,
  requestListRecurring,
  requestCreateEnvelope,
  requestCreateRule,
  requestSetConceptVariable,
  requestSetRecurringStatus,
  requestUpdateEnvelope,
  requestUpdateRule,
} from "./finances-client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Finances browser client", () => {
  it("keeps the legacy extract route for PDF statements", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { review_token: "v1.a.b", rows: [] }));
    const file = new File(["%PDF-1.4 statement"], "extracto.pdf", { type: "application/pdf" });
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

  it("uses the legacy extract route when the chunk plan answers mode single", async () => {
    const review = { review_token: "v1.a.b", rows: [], warnings: [] };
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/finances/extractions") return jsonResponse(200, { mode: "single" });
      if (url === "/api/v1/finances/extract") return jsonResponse(200, review);
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement(
      { accountId: "a1", bankAccountId: "b1", file },
      fetchMock,
    );
    expect(result).toEqual({ ok: true, value: review });
    expect(fetchMock.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual([
      "/api/v1/finances/extractions",
      "/api/v1/finances/extract",
    ]);
  });

  it("plans, runs chunks by index and completes the stateless phases with progress", async () => {
    const review = { review_token: "v1.review", rows: [], warnings: [] };
    const partGates = new Map<number, () => void>();
    const progress: Array<{ completed: number; total: number; stage: string }> = [];
    const partCalls: Array<{ plan_token: string; index: number; text: string }> = [];
    const baseline = {
      rows: [
        {
          source_row: 2,
          occurred_on: "2026-09-01",
          concept: "A",
          amount_minor: -100,
          balance_after_minor: 0,
          currency: "EUR",
        },
      ],
      metadata: {
        opening_balance_minor: null,
        closing_balance_minor: null,
        total_in_minor: null,
        total_out_minor: null,
        period_start: null,
        period_end: null,
      },
    };
    const captured: {
      completeBody: {
        plan_token: string;
        parts: Array<{ index: number; outcome: unknown; part_token: string }>;
        baseline?: unknown;
      } | null;
    } = { completeBody: null };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/finances/extractions") {
        expect(init?.method).toBe("POST");
        expect((init?.body as FormData).get("account_id")).toBe("a1");
        return jsonResponse(200, {
          mode: "chunked",
          extraction_id: "e1",
          plan_token: "v1.plan",
          expires_at: "2026-11-08T10:30:00.000Z",
          chunk_count: 3,
          chunks: [
            { index: 0, text: "chunk-0" },
            { index: 1, text: "chunk-1" },
            { index: 2, text: "chunk-2" },
          ],
          baseline,
        });
      }
      if (url === "/api/v1/finances/extractions/part") {
        const body = JSON.parse(String(init?.body)) as { plan_token: string; index: number; text: string };
        partCalls.push(body);
        await new Promise<void>((resolve) => partGates.set(body.index, resolve));
        return jsonResponse(200, {
          index: body.index,
          outcome: { answers: [{ connectorId: "c", model: "m", part: { rows: [body.index] } }] },
          part_token: `part-${body.index}`,
          expires_at: "2026-11-08T10:30:00.000Z",
        });
      }
      if (url === "/api/v1/finances/extractions/complete") {
        captured.completeBody = JSON.parse(String(init?.body));
        return jsonResponse(200, review);
      }
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const pending = requestExtractStatement(
      {
        accountId: "a1",
        bankAccountId: "b1",
        file,
        onProgress: (value) => progress.push(value),
      },
      fetchMock,
    );
    // Wait until the three part calls are in flight, then finish them out of order.
    for (let attempt = 0; attempt < 100 && partCalls.length < 3; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(partCalls.map((call) => call.index).sort()).toEqual([0, 1, 2]);
    expect(partCalls.every((call) => call.plan_token === "v1.plan")).toBe(true);
    expect(partCalls.map((call) => call.text).sort()).toEqual(["chunk-0", "chunk-1", "chunk-2"]);
    partGates.get(2)!();
    partGates.get(1)!();
    partGates.get(0)!();
    const result = await pending;
    expect(result).toEqual({ ok: true, value: review });
    expect(captured.completeBody?.plan_token).toBe("v1.plan");
    expect(captured.completeBody?.parts.map((part) => part.index)).toEqual([0, 1, 2]);
    expect(captured.completeBody?.baseline).toEqual(baseline);
    expect(captured.completeBody?.parts.map((part) => part.part_token)).toEqual(["part-0", "part-1", "part-2"]);
    expect(captured.completeBody?.parts[0]!.outcome).toEqual({
      answers: [{ connectorId: "c", model: "m", part: { rows: [0] } }],
    });
    expect(progress[0]).toEqual({ completed: 0, total: 0, stage: "plan" });
    expect(progress[1]).toEqual({ completed: 0, total: 3, stage: "parts" });
    expect(progress.filter((entry) => entry.stage === "parts" && entry.completed > 0)).toEqual([
      { completed: 1, total: 3, stage: "parts" },
      { completed: 2, total: 3, stage: "parts" },
      { completed: 3, total: 3, stage: "parts" },
    ]);
    expect(progress.at(-1)).toEqual({ completed: 3, total: 3, stage: "complete" });
  });

  it("resumes a saved chunk plan, skips finished parts and reports checkpoints", async () => {
    const review = { review_token: "v1.resumed", rows: [], warnings: [] };
    const progress: Array<{ completed: number; total: number; stage: string }> = [];
    const partIndexes: number[] = [];
    const savedPlan = {
      mode: "chunked" as const,
      extraction_id: "e1",
      plan_token: "v1.saved-plan",
      expires_at: "2099-01-01T00:00:00.000Z",
      chunk_count: 2,
      chunks: [
        { index: 0, text: "chunk-0" },
        { index: 1, text: "chunk-1" },
      ],
    };
    const savedPart = {
      index: 0,
      outcome: { answers: [{ connectorId: "c", model: "m", part: { rows: [0] } }] },
      part_token: "saved-part-0",
    };
    const captured: {
      completeBody: { plan_token: string; parts: Array<{ index: number; part_token: string }> } | null;
    } = { completeBody: null };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/finances/extractions") throw new Error("plan must not be requested");
      if (url === "/api/v1/finances/extractions/part") {
        const body = JSON.parse(String(init?.body)) as { index: number; plan_token: string };
        partIndexes.push(body.index);
        expect(body.plan_token).toBe("v1.saved-plan");
        return jsonResponse(200, {
          index: body.index,
          outcome: { answers: [{ connectorId: "c", model: "m", part: { rows: [1] } }] },
          part_token: "new-part-1",
          expires_at: "2099-01-01T00:00:00.000Z",
        });
      }
      if (url === "/api/v1/finances/extractions/complete") {
        captured.completeBody = JSON.parse(String(init?.body));
        return jsonResponse(200, review);
      }
      throw new Error(`unexpected ${url}`);
    });
    const savedSnapshots: number[][] = [];
    const savedPlans: unknown[] = [];
    let resets = 0;
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement(
      {
        accountId: "a1",
        bankAccountId: "b1",
        file,
        onProgress: (value) => progress.push(value),
        checkpoint: {
          plan: savedPlan,
          parts: [savedPart],
          savePlan: (plan) => {
            savedPlans.push(plan);
          },
          saveParts: (parts) => {
            savedSnapshots.push(parts.map((part) => part.index));
          },
          resetProgress: () => {
            resets += 1;
          },
        },
      },
      fetchMock,
    );

    expect(result).toEqual({ ok: true, value: review });
    expect(partIndexes).toEqual([1]);
    expect(savedPlans).toEqual([]);
    expect(resets).toBe(0);
    expect(savedSnapshots).toEqual([[0, 1]]);
    expect(captured.completeBody?.plan_token).toBe("v1.saved-plan");
    expect(captured.completeBody?.parts.map((part) => part.part_token)).toEqual(["saved-part-0", "new-part-1"]);
    expect(progress[0]).toEqual({ completed: 0, total: 0, stage: "plan" });
    expect(progress).toContainEqual({ completed: 1, total: 2, stage: "parts" });
    expect(progress).toContainEqual({ completed: 2, total: 2, stage: "parts" });
    expect(progress.at(-1)).toEqual({ completed: 2, total: 2, stage: "complete" });
  });

  it("resets and replans when the saved plan expired", async () => {
    const review = { review_token: "v1.fresh", rows: [], warnings: [] };
    const calls: string[] = [];
    let resets = 0;
    let savedPlans = 0;
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url === "/api/v1/finances/extractions") {
        return jsonResponse(200, {
          mode: "chunked",
          extraction_id: "e2",
          plan_token: "v1.new-plan",
          expires_at: "2099-01-01T00:00:00.000Z",
          chunk_count: 1,
          chunks: [{ index: 0, text: "chunk-0" }],
        });
      }
      if (url === "/api/v1/finances/extractions/part") {
        return jsonResponse(200, {
          index: 0,
          outcome: { answers: [] },
          part_token: "new-part-0",
          expires_at: "2099-01-01T00:00:00.000Z",
        });
      }
      if (url === "/api/v1/finances/extractions/complete") return jsonResponse(200, review);
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement(
      {
        accountId: "a1",
        bankAccountId: "b1",
        file,
        checkpoint: {
          plan: {
            mode: "chunked",
            extraction_id: "old",
            plan_token: "v1.old",
            expires_at: "2000-01-01T00:00:00.000Z",
            chunk_count: 1,
            chunks: [{ index: 0, text: "old" }],
          },
          parts: [{ index: 0, outcome: { answers: [] }, part_token: "old-part" }],
          savePlan: () => {
            savedPlans += 1;
          },
          saveParts: () => {},
          resetProgress: () => {
            resets += 1;
          },
        },
      },
      fetchMock,
    );
    expect(result).toEqual({ ok: true, value: review });
    expect(resets).toBe(1);
    expect(savedPlans).toBe(1);
    expect(calls).toEqual([
      "/api/v1/finances/extractions",
      "/api/v1/finances/extractions/part",
      "/api/v1/finances/extractions/complete",
    ]);
  });

  it("bounds part concurrency to three requests", async () => {
    const review = { review_token: "v1.review", rows: [], warnings: [] };
    let active = 0;
    let peak = 0;
    let started = 0;
    const gates = new Map<number, () => void>();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/finances/extractions") {
        return jsonResponse(200, {
          mode: "chunked",
          extraction_id: "e1",
          plan_token: "v1.plan",
          expires_at: "2026-11-08T10:30:00.000Z",
          chunk_count: 5,
          chunks: [0, 1, 2, 3, 4].map((index) => ({ index, text: `chunk-${index}` })),
        });
      }
      if (url === "/api/v1/finances/extractions/part") {
        const body = JSON.parse(String(init?.body)) as { index: number };
        started += 1;
        active += 1;
        peak = Math.max(peak, active);
        await new Promise<void>((resolve) => gates.set(body.index, () => {
          active -= 1;
          resolve();
        }));
        return jsonResponse(200, {
          index: body.index,
          outcome: { answers: [] },
          part_token: `part-${body.index}`,
          expires_at: "2026-11-08T10:30:00.000Z",
        });
      }
      if (url === "/api/v1/finances/extractions/complete") {
        return jsonResponse(200, review);
      }
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const pending = requestExtractStatement({ accountId: "a1", bankAccountId: "b1", file }, fetchMock);
    for (let attempt = 0; attempt < 100 && started < 3; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(started).toBe(3);
    expect(peak).toBe(3);
    // Resolve one in-flight part; the pool must start the next one.
    gates.get(0)!();
    for (let attempt = 0; attempt < 100 && started < 4; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(started).toBe(4);
    expect(peak).toBe(3);
    for (let index = 1; index < 5; index += 1) {
      for (let attempt = 0; attempt < 100 && !gates.has(index); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      gates.get(index)!();
    }
    const result = await pending;
    expect(result.ok).toBe(true);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("retries a transient part failure once and completes", async () => {
    const review = { review_token: "v1.review", rows: [], warnings: [] };
    const attempts: number[] = [];
    let completeCalled = false;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/finances/extractions") {
        return jsonResponse(200, {
          mode: "chunked",
          extraction_id: "e1",
          plan_token: "v1.plan",
          expires_at: "2026-11-08T10:30:00.000Z",
          chunk_count: 2,
          chunks: [
            { index: 0, text: "chunk-0" },
            { index: 1, text: "chunk-1" },
          ],
        });
      }
      if (url === "/api/v1/finances/extractions/part") {
        const body = JSON.parse(String(init?.body)) as { index: number };
        attempts.push(body.index);
        if (body.index === 1 && attempts.filter((index) => index === 1).length === 1) {
          return jsonResponse(503, { error: { code: "internal", message: "unavailable" } });
        }
        return jsonResponse(200, {
          index: body.index,
          outcome: { answers: [] },
          part_token: `part-${body.index}`,
          expires_at: "2026-11-08T10:30:00.000Z",
        });
      }
      if (url === "/api/v1/finances/extractions/complete") {
        completeCalled = true;
        return jsonResponse(200, review);
      }
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement({ accountId: "a1", bankAccountId: "b1", file }, fetchMock);
    expect(result).toEqual({ ok: true, value: review });
    expect(attempts.filter((index) => index === 1)).toHaveLength(2);
    expect(completeCalled).toBe(true);
  });

  it("falls back to the deterministic route when a part keeps failing", async () => {
    const fallbackReview = { review_token: "v1.review", rows: [], warnings: ["deterministic_fallback"] };
    let partCalls = 0;
    let completeCalled = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/finances/extractions") {
        return jsonResponse(200, {
          mode: "chunked",
          extraction_id: "e1",
          plan_token: "v1.plan",
          expires_at: "2026-11-08T10:30:00.000Z",
          chunk_count: 2,
          chunks: [
            { index: 0, text: "chunk-0" },
            { index: 1, text: "chunk-1" },
          ],
        });
      }
      if (url === "/api/v1/finances/extractions/part") {
        partCalls += 1;
        return jsonResponse(409, {
          error: { code: "conflict", message: "No AI connector could complete the request", details: { reason: "ai_unavailable" } },
        });
      }
      if (url === "/api/v1/finances/extractions/complete") {
        completeCalled = true;
        return jsonResponse(200, fallbackReview);
      }
      if (url === "/api/v1/finances/extract?deterministic=1") {
        return jsonResponse(200, fallbackReview);
      }
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement({ accountId: "a1", bankAccountId: "b1", file }, fetchMock);
    expect(result).toEqual({ ok: true, value: fallbackReview });
    expect(partCalls).toBe(4);
    expect(completeCalled).toBe(false);
  });

  it("surfaces a completion failure instead of returning a review", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/finances/extractions") {
        return jsonResponse(200, {
          mode: "chunked",
          extraction_id: "e1",
          plan_token: "v1.plan",
          expires_at: "2026-11-08T10:30:00.000Z",
          chunk_count: 1,
          chunks: [{ index: 0, text: "chunk-0" }],
        });
      }
      if (url === "/api/v1/finances/extractions/part") {
        return jsonResponse(200, {
          index: 0,
          outcome: { answers: [] },
          part_token: "part-0",
          expires_at: "2026-11-08T10:30:00.000Z",
        });
      }
      if (url === "/api/v1/finances/extractions/complete") {
        void init;
        return jsonResponse(409, {
          error: { code: "conflict", message: "State conflict", request_id: "r1", details: { reason: "extraction_expired" } },
        });
      }
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement({ accountId: "a1", bankAccountId: "b1", file }, fetchMock);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.code).toBe("conflict");
      expect(result.failure.reason).toBe("extraction_expired");
    }
  });

  it("uses the deterministic fallback when the plan rejects an over-limit statement", async () => {
    const fallbackReview = { review_token: "v1.review", rows: [], warnings: ["deterministic_fallback"] };
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/finances/extractions") {
        return jsonResponse(400, {
          error: {
            code: "validation_failed",
            message: "Validation failed",
            details: { reason: "ai_invalid_output", stage: "movements_limit" },
          },
        });
      }
      if (url === "/api/v1/finances/extract?deterministic=1") {
        return jsonResponse(200, fallbackReview);
      }
      throw new Error(`unexpected ${url}`);
    });
    const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
      type: "text/csv",
    });
    const result = await requestExtractStatement({ accountId: "a1", bankAccountId: "b1", file }, fetchMock);
    expect(result).toEqual({ ok: true, value: fallbackReview });
  });

  it("stores nothing in browser storage while extracting", async () => {
    const setItem = vi.fn();
    const store = { setItem, getItem: vi.fn(), removeItem: vi.fn() };
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: store });
    try {
      const review = { review_token: "v1.review", rows: [], warnings: [] };
      const fetchMock = vi.fn(async (url: string) => {
        if (url === "/api/v1/finances/extractions") {
          return jsonResponse(200, {
            mode: "chunked",
            extraction_id: "e1",
            plan_token: "v1.plan",
            expires_at: "2026-11-08T10:30:00.000Z",
            chunk_count: 1,
            chunks: [{ index: 0, text: "chunk-0" }],
          });
        }
        if (url === "/api/v1/finances/extractions/part") {
          return jsonResponse(200, {
            index: 0,
            outcome: { answers: [] },
            part_token: "part-0",
            expires_at: "2026-11-08T10:30:00.000Z",
          });
        }
        if (url === "/api/v1/finances/extractions/complete") return jsonResponse(200, review);
        throw new Error(`unexpected ${url}`);
      });
      const file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
        type: "text/csv",
      });
      const result = await requestExtractStatement({ accountId: "a1", bankAccountId: "b1", file }, fetchMock);
      expect(result.ok).toBe(true);
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it("builds the batch progress title and falls back to the analyzing text", () => {
    const translate = (text: string, params?: Record<string, string | number>) =>
      text.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ""));
    expect(extractionProgressTitle({ completed: 1, total: 5, stage: "parts" }, translate)).toBe(
      "Interpreting batch 2 of 5",
    );
    expect(extractionProgressTitle({ completed: 5, total: 5, stage: "complete" }, translate)).toBe(
      "Interpreting batch 5 of 5",
    );
    expect(extractionProgressTitle({ completed: 0, total: 0, stage: "plan" }, translate)).toBe(
      "Analyzing statement…",
    );
    expect(extractionProgressTitle(null, translate)).toBe("Analyzing statement…");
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

describe("Finances envelopes and manual rule client", () => {
  it("creates and edits envelopes with Idempotency-Key", async () => {
    const envelope = {
      id: "e1",
      account_id: "a1",
      name: "Coche",
      color_slot: "teal",
    };
    const createFetch = vi.fn(async () => jsonResponse(201, { envelope }));
    const created = await requestCreateEnvelope(
      { account_id: "a1", name: "Coche", color_slot: "teal" },
      "k-create",
      createFetch,
    );
    expect(created).toEqual({ ok: true, value: envelope });
    const [createUrl, createInit] = createFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(createUrl).toBe("/api/v1/finances/envelopes");
    expect(createInit.method).toBe("POST");
    expect((createInit.headers as Record<string, string>)["idempotency-key"]).toBe("k-create");
    expect(JSON.parse(String(createInit.body))).toEqual({
      account_id: "a1",
      name: "Coche",
      color_slot: "teal",
    });

    const updateFetch = vi.fn(async () => jsonResponse(200, { envelope: { ...envelope, name: "Casa" } }));
    const updated = await requestUpdateEnvelope("e1", { name: "Casa" }, "k-update", updateFetch);
    expect(updated).toEqual({ ok: true, value: { ...envelope, name: "Casa" } });
    const [updateUrl, updateInit] = updateFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(updateUrl).toBe("/api/v1/finances/envelopes");
    expect(updateInit.method).toBe("PATCH");
    expect((updateInit.headers as Record<string, string>)["idempotency-key"]).toBe("k-update");
    expect(JSON.parse(String(updateInit.body))).toEqual({ id: "e1", name: "Casa" });
  });

  it("creates a manual rule through POST /rules", async () => {
    const rule = { id: "r1", pattern: "mercadona", category_key: "food.groceries" };
    const fetchMock = vi.fn(async () => jsonResponse(201, { rule }));
    const created = await requestCreateRule(
      {
        account_id: "a1",
        pattern: "mercadona",
        category_key: "food.groceries",
        match: "prefix",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "household",
        reimbursable: "no",
        envelope_id: null,
      },
      "k-rule",
      fetchMock,
    );
    expect(created).toEqual({ ok: true, value: rule });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/rules");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("k-rule");
    expect(JSON.parse(String(init.body))).toMatchObject({
      account_id: "a1",
      pattern: "mercadona",
      category_key: "food.groceries",
      match: "prefix",
    });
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
