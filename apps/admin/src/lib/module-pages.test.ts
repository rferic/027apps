import { describe, expect, it } from "vitest";
import { MODULE_PAGES } from "./module-pages";

describe("MODULE_PAGES registry", () => {
  it("registers the Finances categories screen used by the manifest route", () => {
    expect(typeof MODULE_PAGES["finances/categories"]).toBe("function");
    expect(typeof MODULE_PAGES["finances/movements"]).toBe("function");
    expect(typeof MODULE_PAGES["routines/today"]).toBe("function");
    expect(typeof MODULE_PAGES["routines/all"]).toBe("function");
  });
});
