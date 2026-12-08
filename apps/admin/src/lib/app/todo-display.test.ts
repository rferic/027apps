import { describe, expect, it } from "vitest";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  dueLabel,
  dueTag,
  isTaskOverdue,
  plannedTag,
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
    state: "pending" as "pending" | "done",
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

describe("plannedTag and dueTag", () => {
  it("paints the planned day and the deadline as two chips", () => {
    const planned = plannedTag(
      task({ plannedOn: "2026-12-06", plannedTime: "09:30" }),
      "en",
      pwaTranslator("en"),
    );
    const due = dueTag(
      task(),
      { timezone: "Europe/Madrid", now: new Date("2026-12-07T10:00:00Z") },
      "en",
      pwaTranslator("en"),
    );

    expect(planned).toEqual({ text: "Planned for Dec 6, 2026 · 09:30" });
    expect(due).toEqual({ text: "Due: Dec 7, 2026 · 20:00" });
  });

  it("has no chip for the day the task does not have", () => {
    const empty = task({ plannedOn: null, dueOn: null });
    const zone = { timezone: "Europe/Madrid" };

    expect(plannedTag(empty, "en", pwaTranslator("en"))).toBeNull();
    expect(dueTag(empty, zone, "en", pwaTranslator("en"))).toBeNull();
  });

  it("turns the deadline red once its list's day is over, never a done task", () => {
    // 20:00 in Madrid is 19:00 UTC in December.
    const before = dueTag(
      task(),
      { timezone: "Europe/Madrid", now: new Date("2026-12-07T18:59:00Z") },
      "en",
      pwaTranslator("en"),
    );
    const after = dueTag(
      task(),
      { timezone: "Europe/Madrid", now: new Date("2026-12-07T19:01:00Z") },
      "en",
      pwaTranslator("en"),
    );
    const done = dueTag(
      task({ state: "done" }),
      { timezone: "Europe/Madrid", now: new Date("2026-12-08T10:00:00Z") },
      "en",
      pwaTranslator("en"),
    );

    expect(before?.tone).toBeUndefined();
    expect(after?.tone).toBe("bad");
    expect(done?.tone).toBeUndefined();
  });

  it("reads a day without an hour as the end of that day in the list's zone", () => {
    const due = (now: string) =>
      isTaskOverdue("2026-12-07", null, "Europe/Madrid", new Date(now));

    // The deadline is the 8th at 00:00 in Madrid, which is 23:00 UTC on the 7th.
    expect(due("2026-12-07T22:00:00Z")).toBe(false);
    expect(due("2026-12-07T23:30:00Z")).toBe(true);
  });

  it("compares in the list's zone, not the server's", () => {
    // 22:00 UTC is still the 7th in Madrid (23:00) and already the 8th in Tokyo.
    const madrid = isTaskOverdue(
      "2026-12-07",
      "23:30",
      "Europe/Madrid",
      new Date("2026-12-07T22:00:00Z"),
    );
    const tokyo = isTaskOverdue(
      "2026-12-07",
      "23:30",
      "Asia/Tokyo",
      new Date("2026-12-07T22:00:00Z"),
    );

    expect(madrid).toBe(false);
    expect(tokyo).toBe(true);
  });

  it("keeps working with a zone the server does not know", () => {
    expect(
      isTaskOverdue("2026-12-07", "20:00", "Nowhere/Invalid", new Date("2026-12-07T21:00:00Z")),
    ).toBe(true);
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
