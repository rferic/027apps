import { describe, expect, it, vi } from "vitest";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";

const calls = vi.hoisted(() => [] as string[]);
const deleteGoogleConnectionRows = vi.hoisted(() =>
  vi.fn(async (...args: unknown[]): Promise<void> => {
    void args;
    calls.push("google");
  }),
);
const purgeUserPapers = vi.hoisted(() =>
  vi.fn(async (...args: unknown[]) => {
    void args;
    calls.push("papers");
    return { documents_deleted: 0, links_deleted: 0 };
  }),
);

vi.mock("@/lib/dates-google", () => ({
  deleteGoogleConnectionRows,
}));

vi.mock("@027apps/papers/purge.js", () => ({
  purgeUserPapers,
}));

import { purgeUserModuleRows } from "./user-purge";

const db: QueryClient = { query: async () => ({ rows: [] }) };

describe("purgeUserModuleRows pre-purge composition", () => {
  it("runs Google cleanup first, then Papers cleanup, inside the same purge transaction", async () => {
    calls.length = 0;
    deleteGoogleConnectionRows.mockClear();
    purgeUserPapers.mockClear();
    const resolveEventLinkPort = vi.fn(async () => {
      throw new Error("not expected without links");
    });

    await purgeUserModuleRows({ db, resolveEventLinkPort }, "user-1");

    expect(calls).toEqual(["google", "papers"]);
    expect(deleteGoogleConnectionRows).toHaveBeenCalledWith(db, "user-1");
    expect(purgeUserPapers).toHaveBeenCalledTimes(1);
    const [txDb, userId, options] = purgeUserPapers.mock.calls[0] as unknown as [
      QueryClient,
      string,
      { resolveEventLinkPort: unknown; caller?: unknown },
    ];
    expect(txDb).toBe(db);
    expect(userId).toBe("user-1");
    expect(options.resolveEventLinkPort).toBe(resolveEventLinkPort);
    expect(options.caller).toBeUndefined();
  });

  it("stops before Papers cleanup when the Google cleanup fails and forwards an explicit caller", async () => {
    calls.length = 0;
    deleteGoogleConnectionRows.mockClear();
    purgeUserPapers.mockClear();
    deleteGoogleConnectionRows.mockImplementationOnce(async () => {
      calls.push("google");
      throw new Error("google cleanup failed");
    });
    const resolveEventLinkPort = vi.fn();
    const caller = { kind: "session" as const, userId: "admin-1", role: "super_admin" as const };

    await expect(
      purgeUserModuleRows({ db, resolveEventLinkPort, caller }, "user-1"),
    ).rejects.toThrow("google cleanup failed");
    expect(calls).toEqual(["google"]);
    expect(purgeUserPapers).not.toHaveBeenCalled();

    deleteGoogleConnectionRows.mockImplementationOnce(async () => {
      calls.push("google");
    });
    await purgeUserModuleRows({ db, resolveEventLinkPort, caller }, "user-1");
    const [, , options] = purgeUserPapers.mock.calls[0] as unknown as [
      QueryClient,
      string,
      { caller?: unknown },
    ];
    expect(options.caller).toBe(caller);
  });
});
