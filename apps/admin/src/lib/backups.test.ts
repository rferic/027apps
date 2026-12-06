import { describe, expect, it } from "vitest";
import type { BackupRun } from "@027apps/core/backups/types.js";
import { drillAgeDays, isDrillStale } from "./backups";

function run(finishedAt: Date): BackupRun {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    trigger: "drill",
    status: "success",
    claimedAt: finishedAt,
    finishedAt,
    requestedBy: null,
    snapshotId: null,
    sizeBytes: null,
    durationMs: null,
    schemaVersion: null,
    retention: null,
    targetCounts: null,
    sourceCounts: null,
    error: null,
    createdAt: finishedAt,
  };
}

describe("drill staleness", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  it("is stale at 91 days with a 90-day threshold and not at 89", () => {
    expect(isDrillStale(drillAgeDays(run(daysAgo(91)), now), 90)).toBe(true);
    expect(isDrillStale(drillAgeDays(run(daysAgo(89)), now), 90)).toBe(false);
  });

  it("never restored is stale, and the exact threshold is not", () => {
    expect(isDrillStale(drillAgeDays(null, now), 90)).toBe(true);
    expect(isDrillStale(drillAgeDays(run(daysAgo(90)), now), 90)).toBe(false);
  });
});
