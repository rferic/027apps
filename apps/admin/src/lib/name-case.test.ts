import { describe, expect, it } from "vitest";
import { capitalizeName } from "./name-case";

describe("capitalizeName", () => {
  it("uppercases the first letter of each lowercase word", () => {
    expect(capitalizeName("familia")).toBe("Familia");
    expect(capitalizeName("cuenta nómina")).toBe("Cuenta Nómina");
    expect(capitalizeName("mi banco")).toBe("Mi Banco");
  });

  it("keeps existing uppercase letters inside words and acronyms as typed", () => {
    expect(capitalizeName("IBERDROLA")).toBe("IBERDROLA");
    expect(capitalizeName("cuenta BBVA")).toBe("Cuenta BBVA");
    expect(capitalizeName("iBERDROLA")).toBe("IBERDROLA");
    expect(capitalizeName("aGUEDA")).toBe("AGUEDA");
  });

  it("capitalizes single letters and handles empty or blank values", () => {
    expect(capitalizeName("a")).toBe("A");
    expect(capitalizeName("a b")).toBe("A B");
    expect(capitalizeName("")).toBe("");
    expect(capitalizeName("   ")).toBe("");
  });

  it("preserves accents and capitalizes accented initials", () => {
    expect(capitalizeName("águeda")).toBe("Águeda");
    expect(capitalizeName("ÁGUEDA")).toBe("ÁGUEDA");
    expect(capitalizeName("ahorro águeda")).toBe("Ahorro Águeda");
  });

  it("treats hyphens and repeated spaces as word boundaries and trims edges", () => {
    expect(capitalizeName("maría-josé")).toBe("María-José");
    expect(capitalizeName("  cuenta   nómina  ")).toBe("Cuenta   Nómina");
    expect(capitalizeName("san-juan de dios")).toBe("San-Juan De Dios");
  });

  it("leaves punctuation and digits in place and still capitalizes the next letter", () => {
    expect(capitalizeName("(casa) 2")).toBe("(Casa) 2");
    expect(capitalizeName("3m")).toBe("3M");
  });
});
