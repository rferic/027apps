import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { POST as planRoute } from "./extractions/route";
import { POST as partRoute } from "./extractions/part/route";
import { POST as completeRoute } from "./extractions/complete/route";

/**
 * Stateless extraction routes at the door: every phase needs
 * `finances:read_write`, validates its body, maps to the module phase use case
 * and never stores statement content.
 */
const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const phases = vi.hoisted(() => ({
  createExtractionPlan: vi.fn(),
  extractStatementPart: vi.fn(),
  completeExtraction: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) }, encryption: null },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/finances/extraction/phases.js", () => phases);

const review = {
  format: "csv",
  account_id: ACCOUNT,
  bank_account_id: BANK,
  period_start: "2026-11-03",
  period_end: "2026-11-03",
  currency: "EUR",
  rows: [],
  row_count: 0,
  review_token: "v1.a.b",
  token_expires_at: "2026-11-08T12:00:00.000Z",
};

function jsonRequest(path: string, body?: unknown): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function planRequest(file = new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00\n"], "extracto.csv", { type: "text/csv" })): Request {
  const form = new FormData();
  form.set("account_id", ACCOUNT);
  form.set("bank_account_id", BANK);
  form.set("file", file);
  return new Request("http://localhost/api/v1/finances/extractions", {
    method: "POST",
    body: form,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  phases.createExtractionPlan.mockResolvedValue({ mode: "single" });
  phases.extractStatementPart.mockResolvedValue({
    index: 0,
    outcome: { answers: [] },
    part_token: "v1.part.sig",
    expires_at: "2026-11-08T10:30:00.000Z",
  });
  phases.completeExtraction.mockResolvedValue(review);
});

describe("Finances stateless extraction routes", () => {
  it("requires finances:read_write and authentication on all three phases", async () => {
    for (const call of [
      () => planRoute(planRequest()),
      () => partRoute(jsonRequest("/extractions/part", { plan_token: "t", index: 0, text: "x" })),
      () =>
        completeRoute(
          jsonRequest("/extractions/complete", { plan_token: "t", parts: [{ index: 0, outcome: {}, part_token: "p" }] }),
        ),
    ]) {
      infra.caller = { kind: "anon" };
      expect((await call()).status).toBe(401);
      infra.caller = session;
      infra.scopes = null;
      expect((await call()).status).toBe(403);
      infra.scopes = ["finances:read"];
      expect((await call()).status).toBe(403);
    }
    expect(phases.createExtractionPlan).not.toHaveBeenCalled();
    expect(phases.extractStatementPart).not.toHaveBeenCalled();
    expect(phases.completeExtraction).not.toHaveBeenCalled();
  });

  it("plans a multipart upload and returns the chunked plan or mode single", async () => {
    const single = await planRoute(planRequest());
    expect(single.status).toBe(200);
    await expect(single.json()).resolves.toEqual({ mode: "single" });
    const [deps, input] = phases.createExtractionPlan.mock.calls[0]!;
    expect(deps.settingsEncryptionKey).toBe(Buffer.alloc(32, 7).toString("base64"));
    expect(input).toMatchObject({
      accountId: ACCOUNT,
      bankAccountId: BANK,
      userId: session.kind === "session" ? session.userId : "",
      maxFileBytes: 4 * 1024 * 1024,
      locale: "en",
      ocrEnabled: true,
      selection: null,
    });
    expect(input.file.bytes).toBeInstanceOf(Uint8Array);
    expect(input.file.name).toBe("extracto.csv");

    const chunked = {
      mode: "chunked",
      extraction_id: "44444444-4444-4444-8444-111111111111",
      plan_token: "v1.plan.sig",
      expires_at: "2026-11-08T10:30:00.000Z",
      chunk_count: 1,
      chunks: [{ index: 0, text: "chunk" }],
    };
    phases.createExtractionPlan.mockResolvedValue(chunked);
    const response = await planRoute(planRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(chunked);
  });

  it("validates the part body and forwards token, index, text and caller", async () => {
    const missing = await partRoute(jsonRequest("/extractions/part", { plan_token: "t", index: 0 }));
    expect(missing.status).toBe(400);
    const extra = await partRoute(
      jsonRequest("/extractions/part", { plan_token: "t", index: 0, text: "x", account_id: ACCOUNT }),
    );
    expect(extra.status).toBe(400);
    const badIndex = await partRoute(
      jsonRequest("/extractions/part", { plan_token: "t", index: 1.5, text: "x" }),
    );
    expect(badIndex.status).toBe(400);
    expect(phases.extractStatementPart).not.toHaveBeenCalled();

    const response = await partRoute(
      jsonRequest("/extractions/part", { plan_token: "v1.plan.sig", index: 1, text: "chunk text" }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ index: 0, part_token: "v1.part.sig" });
    expect(phases.extractStatementPart).toHaveBeenCalledWith(
      expect.objectContaining({ settingsEncryptionKey: expect.any(String), ocrEnabled: true }),
      {
        planToken: "v1.plan.sig",
        index: 1,
        text: "chunk text",
        userId: session.kind === "session" ? session.userId : "",
      },
    );
  });

  it("validates the complete body and forwards ordered part inputs", async () => {
    const missing = await completeRoute(jsonRequest("/extractions/complete", { plan_token: "t" }));
    expect(missing.status).toBe(400);
    const extra = await completeRoute(
      jsonRequest("/extractions/complete", { plan_token: "t", parts: [], extra: true }),
    );
    expect(extra.status).toBe(400);
    expect(phases.completeExtraction).not.toHaveBeenCalled();

    const outcome = { answers: [{ connectorId: "c", model: "m", part: { rows: [] } }] };
    const response = await completeRoute(
      jsonRequest("/extractions/complete", {
        plan_token: "v1.plan.sig",
        parts: [{ index: 0, outcome, part_token: "v1.part.sig" }],
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(review);
    expect(phases.completeExtraction).toHaveBeenCalledWith(
      { db: expect.anything(), settingsEncryptionKey: expect.any(String) },
      {
        planToken: "v1.plan.sig",
        parts: [{ index: 0, outcome, partToken: "v1.part.sig" }],
        userId: session.kind === "session" ? session.userId : "",
      },
    );
  });
});
