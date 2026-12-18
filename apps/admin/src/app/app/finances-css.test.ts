import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Finances' CSS lives inside the PWA shell: the module tabs wrap onto several
 * rows so every section stays visible without horizontal scrolling at narrow
 * widths, and the layout uses minmax(0, 1fr) so no text or control pushes the
 * viewport sideways.
 */
const CSS = readFileSync(fileURLToPath(new URL("./app.css", import.meta.url)), "utf8");

const rule = (selector: string): string =>
  new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[\\s\\S]*?\\}`).exec(CSS)?.[0] ??
  "";

describe("Finances PWA CSS", () => {
  it("wraps the module navigation and account pills so every tab stays visible", () => {
    const tabs = rule(".app-fin-tabs,\n.app-fin-accounts");
    expect(tabs).toContain("min-width: 0");
    expect(tabs).toContain("max-width: 100%");
    expect(tabs).toContain("flex-wrap: wrap");
    expect(tabs).not.toContain("overflow-x: auto");
    expect(CSS).toMatch(/\.app-fin-tab,\s*\.app-fin-account-pill\s*\{[^}]*min-height: 44px/);
    expect(rule(".app-fin-chips")).toContain("flex-wrap: wrap");
  });

  it("uses safe grids and wrapping so 390 px never scrolls sideways", () => {
    expect(rule(".app-fin-field-row")).toContain("repeat(2, minmax(0, 1fr))");
    expect(rule(".app-fin-year-months")).toContain("repeat(12, minmax(0, 1fr))");
    expect(rule(".app-fin-summary-value")).toContain("overflow-wrap: anywhere");
    expect(rule(".app-fin-chip span:first-child")).toContain("overflow-wrap: anywhere");
  });

  it("keeps the 44 px targets and visible focus rings", () => {
    expect(rule(".app-fin-filter-button")).toContain("min-height: 44px");
    expect(rule(".app-fin-link-button")).toContain("min-height: 44px");
    expect(rule(".app-fin-filter-button:focus-visible")).toContain("outline: 2px solid");
    expect(rule(".app-fin-chip:focus-visible")).toContain("outline: 2px solid");
  });
});
