import { describe, expect, it, vi } from "vitest";
import { runGoogleSyncTick } from "./dates-google-tick";

const createGoogleRuntime = vi.fn();
const runDueGoogleSyncs = vi.fn();

vi.mock("@/lib/dates-google", () => ({
  createGoogleRuntime: (...args: unknown[]) => createGoogleRuntime(...args),
}));

vi.mock("@/lib/api/door", () => ({
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/dates/google/sync.js", () => ({
  runDueGoogleSyncs: (...args: unknown[]) => runDueGoogleSyncs(...args),
}));

/** A query client whose only answered query is the module-registry probe. */
function dbWithRegistry(active: boolean) {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes("module_registry")) {
        return { rows: active ? [{ "?column?": 1 }] : [] };
      }
      return { rows: [] };
    }),
  };
}

const EMPTY = { configured: false, connections: 0, synced: 0, needs_reauth: 0, errors: 0 };

describe("runGoogleSyncTick lifecycle gate (F-01)", () => {
  it("returns no work and never builds the runtime while Dates is not active", async () => {
    createGoogleRuntime.mockReset();
    const db = dbWithRegistry(false);

    const result = await runGoogleSyncTick({ db, encryption: null });

    expect(result).toEqual(EMPTY);
    expect(createGoogleRuntime).not.toHaveBeenCalled();
  });

  it("runs the sync tick while Dates is active", async () => {
    createGoogleRuntime.mockReset();
    createGoogleRuntime.mockResolvedValue({ deps: { store: {}, encryption: null } });
    runDueGoogleSyncs.mockReset();
    runDueGoogleSyncs.mockResolvedValue({ connections: 1, synced: 1, needs_reauth: 0, errors: 0 });
    const db = dbWithRegistry(true);

    const result = await runGoogleSyncTick({ db, encryption: null });

    expect(createGoogleRuntime).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      configured: true,
      connections: 1,
      synced: 1,
      needs_reauth: 0,
      errors: 0,
    });
  });
});
