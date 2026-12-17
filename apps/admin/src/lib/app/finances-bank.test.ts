import { describe, expect, it } from "vitest";
import {
  financesBankChoices,
  firstParamRecord,
  firstParamValue,
  resolveFinancesBankFilter,
} from "./finances-bank";

const BANK_A = "22222222-2222-4222-8222-222222222222";
const BANK_B = "22222222-2222-4222-8222-333333333333";

describe("Finances PWA bank filter helpers", () => {
  it("lists the group bank accounts and resolves a valid filter", () => {
    const banks = financesBankChoices({
      bank_accounts: [
        { id: BANK_A, name: "Nómina" },
        { id: BANK_B, name: "Ahorro" },
      ],
    });
    expect(banks).toEqual([
      { id: BANK_A, name: "Nómina" },
      { id: BANK_B, name: "Ahorro" },
    ]);
    expect(resolveFinancesBankFilter(banks, BANK_B)).toBe(BANK_B);
    expect(resolveFinancesBankFilter(banks, "unknown")).toBeNull();
    expect(resolveFinancesBankFilter(banks, "")).toBeNull();
  });

  it("hides the filter with zero or one bank account", () => {
    expect(financesBankChoices(null)).toEqual([]);
    const one = [{ id: BANK_A, name: "Nómina" }];
    expect(resolveFinancesBankFilter(one, BANK_A)).toBeNull();
  });

  it("normalizes query values and keeps the flat record", () => {
    expect(firstParamValue("account")).toBe("account");
    expect(firstParamValue(["first", "second"])).toBe("first");
    expect(firstParamValue(undefined)).toBe("");
    expect(
      firstParamRecord({
        account: "a1",
        bank_account: ["b2", "ignored"],
        empty: "",
        missing: undefined,
      }),
    ).toEqual({ account: "a1", bank_account: "b2" });
  });
});
