import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { DocumentsDomainError } from "@027apps/documents/errors.js";

const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const FIXTURE_NUMBER = "SECRET-1234-Z";

const infra = vi.hoisted(() => ({
  scopes: ["documents:read", "documents:read_write"] as string[] | null,
  counts: new Map<string, number>(),
  increments: [] as { key: string; windowStart: string; expiresAt: string }[],
  scopesChecked: [] as { caller: Caller; key: string }[],
}));

const service = vi.hoisted(() => ({ revealDocumentNumber: vi.fn() }));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => ({ kind: "session", userId: USER, role: "user" }),
    deps: {
      moduleScopes: async (caller: Caller, key: string) => {
        infra.scopesChecked.push({ caller, key });
        return infra.scopes;
      },
      rateLimitStorage: {
        increment: async (key: string, windowStart: Date, expiresAt: Date, amount = 1) => {
          infra.increments.push({
            key,
            windowStart: windowStart.toISOString(),
            expiresAt: expiresAt.toISOString(),
          });
          const count = (infra.counts.get(key) ?? 0) + amount;
          infra.counts.set(key, count);
          return { count };
        },
      },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) } },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/documents/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/documents/service.js")>()),
  ...service,
}));

import { revealDocumentNumberForUser } from "./documents";

beforeEach(() => {
  vi.clearAllMocks();
  infra.scopes = ["documents:read", "documents:read_write"];
  infra.counts.clear();
  infra.increments.length = 0;
  infra.scopesChecked.length = 0;
  service.revealDocumentNumber.mockResolvedValue({ number: FIXTURE_NUMBER });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("revealDocumentNumberForUser", () => {
  it("checks module access and returns the revealed number", async () => {
    await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toEqual({
      ok: true,
      number: FIXTURE_NUMBER,
    });
    expect(infra.scopesChecked).toEqual([
      { caller: { kind: "session", userId: USER, role: "user" }, key: "documents" },
    ]);
    expect(service.revealDocumentNumber).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
    );
  });

  it("answers not_found without module access and never calls the reveal", async () => {
    infra.scopes = null;
    await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    infra.scopes = ["documents:read_write"];
    await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(service.revealDocumentNumber).not.toHaveBeenCalled();
  });

  it("maps not_found and unexpected failures without returning any number", async () => {
    service.revealDocumentNumber.mockRejectedValueOnce(
      new DocumentsDomainError("not_found", "Document not found"),
    );
    await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    service.revealDocumentNumber.mockRejectedValueOnce(new Error("boom"));
    await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "failed",
    });
  });

  it("shares the 60-per-hour reveal budget per user", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:05:00.000Z"));

    for (let index = 0; index < 60; index += 1) {
      await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toMatchObject({
        ok: true,
      });
    }
    await expect(revealDocumentNumberForUser(USER, DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "rate_limited",
    });
    expect(service.revealDocumentNumber).toHaveBeenCalledTimes(60);
    expect(infra.increments[0]).toEqual({
      key: `documents:number-reveal:${USER}`,
      windowStart: "2026-12-20T12:00:00.000Z",
      expiresAt: "2026-12-20T13:00:00.000Z",
    });
  });
});
