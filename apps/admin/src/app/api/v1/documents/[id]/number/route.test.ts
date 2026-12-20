import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller, LogEntry } from "@027apps/core/api/types.js";
import { DocumentsDomainError } from "@027apps/documents/errors.js";

/**
 * GET /api/v1/documents/{id}/number: the only path to the full number.
 *
 * It requires `documents:read` on the module, answers with `no-store`, never
 * writes the number to the log and spends a 60-per-hour budget per user.
 */
const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const FIXTURE_NUMBER = "SECRET-1234-Z";

const session: Caller = { kind: "session", userId: USER, role: "user" };

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
  logs: [] as LogEntry[],
  increments: [] as { key: string; windowStart: string; expiresAt: string; amount: number }[],
  counts: new Map<string, number>(),
}));

const service = vi.hoisted(() => ({ revealDocumentNumber: vi.fn() }));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: {
        increment: async (
          key: string,
          windowStart: Date,
          expiresAt: Date,
          amount = 1,
        ) => {
          infra.increments.push({
            key,
            windowStart: windowStart.toISOString(),
            expiresAt: expiresAt.toISOString(),
            amount,
          });
          const count = (infra.counts.get(key) ?? 0) + amount;
          infra.counts.set(key, count);
          return { count };
        },
      },
      logger: (entry: LogEntry) => infra.logs.push(entry),
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/documents/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/documents/service.js")>()),
  ...service,
}));

import { GET } from "./route";

function request(id = DOCUMENT): Request {
  return new Request(`http://localhost/api/v1/documents/${id}/number`);
}

function params(id = DOCUMENT): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["documents:read", "documents:read_write"];
  infra.logs.length = 0;
  infra.increments.length = 0;
  infra.counts.clear();
  service.revealDocumentNumber.mockResolvedValue({ number: FIXTURE_NUMBER });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/v1/documents/{id}/number", () => {
  it("requires a session and the documents:read scope", async () => {
    infra.caller = { kind: "anon" };
    const anonymous = await GET(request(), params());
    expect(anonymous.status).toBe(401);
    expect(service.revealDocumentNumber).not.toHaveBeenCalled();

    infra.caller = session;
    infra.scopes = null;
    const noAccess = await GET(request(), params());
    expect(noAccess.status).toBe(403);
    infra.scopes = ["documents:read_write"];
    const missingRead = await GET(request(), params());
    expect(missingRead.status).toBe(403);
    expect(service.revealDocumentNumber).not.toHaveBeenCalled();
  });

  it("returns only the number with no-store and never writes it to the log", async () => {
    const response = await GET(request(), params());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ number: FIXTURE_NUMBER });
    expect(service.revealDocumentNumber).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
    );
    expect(infra.logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(infra.logs)).not.toContain(FIXTURE_NUMBER);
  });

  it("maps a missing or hidden document to the ADR 0007 not_found envelope", async () => {
    service.revealDocumentNumber.mockRejectedValue(
      new DocumentsDomainError("not_found", "Document not found"),
    );
    const response = await GET(request(), params());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "not_found" },
    });
    expect(JSON.stringify(infra.logs)).not.toContain(FIXTURE_NUMBER);
  });

  it("limits reveals to 60 per user per hour across documents", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:05:00.000Z"));

    for (let index = 0; index < 60; index += 1) {
      const id = index % 2 === 0 ? DOCUMENT : "22222222-2222-4222-8222-222222222222";
      const allowed = await GET(request(id), params(id));
      expect(allowed.status, `request ${index + 1}`).toBe(200);
    }
    const denied = await GET(request(), params());

    expect(denied.status).toBe(429);
    expect(denied.headers.get("retry-after")).toBe("3300");
    await expect(denied.json()).resolves.toMatchObject({ error: { code: "rate_limited" } });
    expect(service.revealDocumentNumber).toHaveBeenCalledTimes(60);
    expect(infra.increments).toHaveLength(61);
    expect(infra.increments[0]).toMatchObject({
      key: `documents:number-reveal:${USER}`,
      windowStart: "2026-12-20T12:00:00.000Z",
      expiresAt: "2026-12-20T13:00:00.000Z",
      amount: 1,
    });
    expect(new Set(infra.increments.map((entry) => entry.key))).toEqual(
      new Set([`documents:number-reveal:${USER}`]),
    );
  });
});
