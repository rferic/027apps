import { describe, expect, it, vi } from "vitest";
import { upgradeModule } from "@/lib/module-mutations";
import { runModuleUpgrade, upgradeOutcome } from "./module-upgrade";

vi.mock("@/lib/module-mutations", () => ({
  upgradeModule: vi.fn(),
}));

describe("upgradeOutcome", () => {
  it("accepts a successful upgrade", () => {
    expect(upgradeOutcome({ ok: true })).toEqual({ kind: "success" });
  });

  it("treats a stale not_newer conflict as already up to date", () => {
    expect(
      upgradeOutcome({
        ok: false,
        code: "conflict",
        requestId: "req-409",
        details: { code: "not_newer" },
      }),
    ).toEqual({ kind: "success" });
  });

  it("keeps other conflicts and failures as errors", () => {
    const conflict = { ok: false as const, code: "conflict", requestId: "req-409" };
    const validation = { ok: false as const, code: "validation_failed", requestId: "req-400" };

    expect(upgradeOutcome(conflict)).toEqual({ kind: "error", failure: conflict });
    expect(upgradeOutcome(validation)).toEqual({ kind: "error", failure: validation });
    expect(
      upgradeOutcome({ ok: false, code: "conflict", details: { code: "something_else" } }),
    ).toMatchObject({ kind: "error" });
  });
});

describe("runModuleUpgrade", () => {
  it("invokes the upgrade mutation and refreshes the view on success", async () => {
    vi.mocked(upgradeModule).mockResolvedValue({ ok: true });
    const refresh = vi.fn();
    const onFailure = vi.fn();

    await runModuleUpgrade(
      { current: false },
      { moduleKey: "finances", mutate: upgradeModule, refresh, onFailure },
    );

    expect(upgradeModule).toHaveBeenCalledWith("finances");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("refreshes instead of reporting a stale not_newer conflict", async () => {
    vi.mocked(upgradeModule).mockResolvedValue({
      ok: false,
      code: "conflict",
      details: { code: "not_newer" },
    });
    const refresh = vi.fn();
    const onFailure = vi.fn();

    await runModuleUpgrade(
      { current: false },
      { moduleKey: "finances", mutate: upgradeModule, refresh, onFailure },
    );

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("reports a failure without refreshing", async () => {
    const failure = { ok: false as const, code: "conflict", requestId: "req-409" };
    vi.mocked(upgradeModule).mockResolvedValue(failure);
    const refresh = vi.fn();
    const onFailure = vi.fn();

    await runModuleUpgrade(
      { current: false },
      { moduleKey: "finances", mutate: upgradeModule, refresh, onFailure },
    );

    expect(refresh).not.toHaveBeenCalled();
    expect(onFailure).toHaveBeenCalledWith(failure);
  });

  it("sends one request for two clicks in a row and releases the gate", async () => {
    let resolve!: (value: { ok: true }) => void;
    const pending = new Promise<{ ok: true }>((done) => {
      resolve = done;
    });
    const mutate = vi.fn(() => pending);
    const gate = { current: false };
    const options = { moduleKey: "finances", mutate, refresh: vi.fn(), onFailure: vi.fn() };

    const first = runModuleUpgrade(gate, options);
    const second = runModuleUpgrade(gate, options);

    expect(mutate).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await Promise.all([first, second]);
    expect(gate.current).toBe(false);
  });

  it("releases the gate when the request throws", async () => {
    const gate = { current: false };

    await expect(
      runModuleUpgrade(gate, {
        moduleKey: "finances",
        mutate: async () => {
          throw new Error("network down");
        },
        refresh: vi.fn(),
        onFailure: vi.fn(),
      }),
    ).rejects.toThrow("network down");
    expect(gate.current).toBe(false);
  });
});
