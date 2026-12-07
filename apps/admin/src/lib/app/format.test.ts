import { describe, expect, it } from "vitest";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  amountInputValue,
  balanceTone,
  formatCalendarDate,
  formatMemberCount,
  formatMoney,
  memberBalanceLabel,
  ownBalanceLabel,
  parseAmountToMinor,
  parseShareToMinor,
  todayISO,
} from "./format";

const en = pwaTranslator("en");
const es = pwaTranslator("es");

describe("formatMoney", () => {
  it("formats integer minor units in the request language", () => {
    expect(formatMoney(1234, "EUR", "en")).toBe("€12.34");
    expect(formatMoney(1234, "EUR", "es")).toContain("12,34");
    expect(formatMoney(1234, "EUR", "es")).toContain("€");
  });

  it("never hides the number when the currency code is unknown", () => {
    expect(formatMoney(1234, "NOT-A-CODE", "en")).toContain("12.34");
  });
});

describe("parseAmountToMinor", () => {
  it("accepts both decimal separators and a whole amount", () => {
    expect(parseAmountToMinor("12,34")).toBe(1234);
    expect(parseAmountToMinor("12.34")).toBe(1234);
    expect(parseAmountToMinor("12")).toBe(1200);
    expect(parseAmountToMinor(" 1 234,50 ")).toBe(123450);
  });

  it("rejects zero, negative, malformed and over-precise amounts", () => {
    expect(parseAmountToMinor("0")).toBeNull();
    expect(parseAmountToMinor("-3")).toBeNull();
    expect(parseAmountToMinor("abc")).toBeNull();
    expect(parseAmountToMinor("12,345")).toBeNull();
    expect(parseAmountToMinor(null)).toBeNull();
  });
});

describe("parseShareToMinor", () => {
  it("accepts zero, whole amounts and both decimal separators", () => {
    expect(parseShareToMinor("0")).toBe(0);
    expect(parseShareToMinor("0,00")).toBe(0);
    expect(parseShareToMinor("18,15")).toBe(1815);
    expect(parseShareToMinor("18.15")).toBe(1815);
  });

  it("rejects negative, malformed and over-precise shares", () => {
    expect(parseShareToMinor("-1")).toBeNull();
    expect(parseShareToMinor("abc")).toBeNull();
    expect(parseShareToMinor("1,234")).toBeNull();
    expect(parseShareToMinor(null)).toBeNull();
  });
});

describe("amountInputValue", () => {
  it("prefills with the language's decimal separator", () => {
    expect(amountInputValue(1234, "en")).toBe("12.34");
    expect(amountInputValue(1234, "es")).toBe("12,34");
    expect(amountInputValue(1200, "es")).toBe("12,00");
  });
});

describe("formatCalendarDate", () => {
  it("formats a calendar date without shifting the day", () => {
    expect(formatCalendarDate("2026-12-07", "en")).toBe("Dec 7, 2026");
    expect(formatCalendarDate("2026-12-07", "es")).toBe("7 dic 2026");
  });

  it("returns a dash for an invalid date", () => {
    expect(formatCalendarDate("2026-13-01", "en")).toBe("—");
    expect(formatCalendarDate("not-a-date", "en")).toBe("—");
  });
});

describe("todayISO", () => {
  it("returns the UTC calendar day", () => {
    expect(todayISO(new Date("2026-12-07T23:30:00Z"))).toBe("2026-12-07");
  });
});

describe("formatMemberCount", () => {
  it("pluralizes in the request language", () => {
    expect(formatMemberCount(1, es)).toBe("1 miembro");
    expect(formatMemberCount(4, es)).toBe("4 miembros");
    expect(formatMemberCount(1, en)).toBe("1 member");
    expect(formatMemberCount(4, en)).toBe("4 members");
  });
});

describe("balance labels", () => {
  it("never renders a zero as money", () => {
    expect(ownBalanceLabel(0, "EUR", "en", en)).toBe("All settled");
    expect(
      memberBalanceLabel({
        name: "Ana",
        amountMinor: 0,
        isViewer: true,
        currency: "EUR",
        locale: "en",
        tr: en,
      }),
    ).toBe("All settled");
  });

  it("speaks from the viewer's point of view for their own balance", () => {
    expect(ownBalanceLabel(1200, "EUR", "en", en)).toBe("You are owed €12.00");
    expect(ownBalanceLabel(-840, "EUR", "en", en)).toBe("You owe €8.40");
  });

  it("names other members instead of saying 'you'", () => {
    expect(
      memberBalanceLabel({
        name: "Luis",
        amountMinor: 1200,
        isViewer: false,
        currency: "EUR",
        locale: "en",
        tr: en,
      }),
    ).toBe("Luis is owed €12.00");
    expect(
      memberBalanceLabel({
        name: "Luis",
        amountMinor: -840,
        isViewer: false,
        currency: "EUR",
        locale: "en",
        tr: en,
      }),
    ).toBe("Luis owes €8.40");
  });

  it("maps the sign to a semantic tone", () => {
    expect(balanceTone(1)).toBe("positive");
    expect(balanceTone(-1)).toBe("negative");
    expect(balanceTone(0)).toBe("zero");
  });
});
