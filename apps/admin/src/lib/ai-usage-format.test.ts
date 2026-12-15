import { describe, expect, it } from "vitest";
import {
  formatDateTime,
  formatInteger,
  formatMicros,
  moduleLabel,
  parseUsageFilters,
  usageHref,
  usagePageCount,
} from "./ai-usage-format";

describe("AI usage filters and formatting", () => {
  it("parses only valid URL filters and drops the rest", () => {
    expect(
      parseUsageFilters({
        module: "finanzas",
        connector: "00000000-0000-4000-8000-000000000001",
        outcome: "cap_blocked",
        from: "2026-12-01",
        to: "2026-12-31",
      }),
    ).toEqual({
      moduleKey: "finanzas",
      connectorId: "00000000-0000-4000-8000-000000000001",
      outcome: "cap_blocked",
      from: "2026-12-01",
      to: "2026-12-31",
    });

    expect(
      parseUsageFilters({
        module: "  ",
        connector: "not-a-uuid",
        outcome: "nope",
        from: "2026-02-31",
        to: "bad",
      }),
    ).toEqual({});
  });

  it("builds canonical pagination links with the active filters", () => {
    expect(usageHref({ moduleKey: "finanzas", outcome: "ok" }, 1)).toBe(
      "/panel/ai-usage?module=finanzas&outcome=ok",
    );
    expect(usageHref({ from: "2026-12-01" }, 3)).toBe(
      "/panel/ai-usage?from=2026-12-01&page=3",
    );
    expect(usageHref({}, 1)).toBe("/panel/ai-usage");
    expect(usagePageCount(0)).toBe(1);
    expect(usagePageCount(51)).toBe(2);
  });

  it("formats micros as money, numbers and timestamps deterministically", () => {
    expect(formatMicros(150_000, "EUR", "en")).toContain("0.15");
    expect(formatMicros(50_000_000, "USD", "en")).toContain("50");
    expect(formatMicros(1, "EUR", "en")).toContain("0");
    expect(formatInteger(12345, "en")).toBe("12,345");
    expect(
      formatDateTime("2026-12-10T10:00:00.000Z", { locale: "en", timeZone: "UTC" }),
    ).toContain("2026");
  });

  it("labels known modules and falls back to a capitalized key", () => {
    expect(moduleLabel("finanzas")).toBe("Finanzas");
    expect(moduleLabel("notnow")).toBe("NotNow");
    expect(moduleLabel("oweno")).toBe("OweNo");
    expect(moduleLabel("documents")).toBe("Documents");
  });
});
