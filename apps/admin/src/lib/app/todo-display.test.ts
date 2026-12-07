import { describe, expect, it } from "vitest";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  dueLabel,
  recurrenceLabel,
  repeatLabel,
  requestExpiryLabel,
  seasonPeriodLabel,
} from "./todo-display";

function task(overrides: Record<string, unknown> = {}) {
  return {
    dueOn: "2026-12-07",
    dueTime: "20:00" as string | null,
    plannedOn: null as string | null,
    plannedTime: null as string | null,
    recurrence: "none" as const,
    repeatUntil: null as string | null,
    assigneeId: null as string | null,
    assigneeName: "",
    power: null as number | null,
    ...overrides,
  };
}

describe("dueLabel", () => {
  it("writes the deadline in the request language", () => {
    expect(dueLabel(task(), "en", pwaTranslator("en"))).toBe("Dec 7, 2026 · 20:00");
    expect(dueLabel(task(), "es", pwaTranslator("es"))).toBe("7 dic 2026 · 20:00");
  });

  it("keeps a day without a time as a day", () => {
    expect(dueLabel(task({ dueTime: null }), "en", pwaTranslator("en"))).toBe("Dec 7, 2026");
  });

  it("falls back to the planned day and says so", () => {
    const label = dueLabel(
      task({ dueOn: null, dueTime: null, plannedOn: "2026-12-07", plannedTime: "09:30" }),
      "es",
      pwaTranslator("es"),
    );

    expect(label).toBe("Prevista para 7 dic 2026 · 09:30");
  });

  it("returns null when the task has neither day", () => {
    expect(
      dueLabel(
        task({ dueOn: null, dueTime: null, plannedOn: null, plannedTime: null }),
        "en",
        pwaTranslator("en"),
      ),
    ).toBeNull();
  });
});

describe("repeatLabel", () => {
  it("translates the recurrence and its end date", () => {
    const label = repeatLabel(
      task({ recurrence: "daily", repeatUntil: "2026-12-31" }),
      "es",
      pwaTranslator("es"),
    );

    expect(label).toBe("Diaria · Hasta 31 dic 2026");
  });

  it("is null for a one-off task", () => {
    expect(recurrenceLabel("none", pwaTranslator("en"))).toBeNull();
  });
});

describe("requestExpiryLabel", () => {
  it("writes when a request stops asking, in the request language", () => {
    const expiry = "2026-12-07T18:00:00.000000Z";

    expect(requestExpiryLabel(expiry, "en", pwaTranslator("en"))).toBe(
      "expires Dec 7, 2026 18:00",
    );
    expect(requestExpiryLabel(expiry, "es", pwaTranslator("es"))).toBe(
      "caduca 7 dic 2026 18:00",
    );
  });
});

describe("seasonPeriodLabel", () => {
  it("names the season period, endless included", () => {
    const tr = pwaTranslator("en");
    expect(seasonPeriodLabel("weekly", tr)).toBe("Weekly");
    expect(seasonPeriodLabel("monthly", tr)).toBe("Monthly");
    expect(seasonPeriodLabel("yearly", tr)).toBe("Yearly");
    expect(seasonPeriodLabel("infinite", tr)).toBe("Endless");
  });
});
