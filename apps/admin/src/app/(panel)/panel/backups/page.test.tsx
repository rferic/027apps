import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BackupRun } from "@027apps/core/backups/types.js";
import { BackupsTable, formatBytes, formatDuration } from "./page";

const run: BackupRun = {
  id: "00000000-0000-4000-8000-000000000001",
  trigger: "schedule",
  status: "success",
  claimedAt: new Date("2026-12-05T03:00:00Z"),
  finishedAt: new Date("2026-12-05T03:01:20Z"),
  requestedBy: null,
  snapshotId: "abcdef1234567890",
  sizeBytes: 918_632,
  durationMs: 80_000,
  schemaVersion: 44,
  retention: { hourly: 24 },
  targetCounts: null,
  sourceCounts: null,
  error: null,
  createdAt: new Date("2026-12-05T03:00:00Z"),
};

describe("BackupsTable", () => {
  it("shows the schema version, the size and the status", () => {
    const html = renderToStaticMarkup(
      <BackupsTable runs={[run]} locale="en" timeZone="UTC" messages={{}} />,
    );
    expect(html).toContain("44");
    expect(html).toContain("897.1 KiB");
    expect(html).toContain("Succeeded");
    expect(html).toContain("Dec 5, 2026");
  });

  it("renders an empty state instead of an empty table", () => {
    const html = renderToStaticMarkup(
      <BackupsTable runs={[]} locale="en" timeZone="UTC" messages={{}} />,
    );
    expect(html).toContain("No backups yet.");
    expect(html).not.toContain("<table");
  });

  it("formats bytes and durations without inventing values", () => {
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes(900)).toBe("900 B");
    expect(formatBytes(918_632)).toBe("897.1 KiB");
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(80_000)).toBe("1m 20s");
  });
});
