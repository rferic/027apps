import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Finances' CSS lives inside the PWA shell: the module tabs stay in one
 * horizontally scrollable row (owner preference over wrapping onto a second
 * line), the account pills wrap, and the layout uses minmax(0, 1fr) so no
 * text or control pushes the viewport sideways.
 */
const CSS = readFileSync(fileURLToPath(new URL("./app.css", import.meta.url)), "utf8");

const rule = (selector: string): string =>
  new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[\\s\\S]*?\\}`).exec(CSS)?.[0] ??
  "";

describe("Finances PWA CSS", () => {
  it("keeps the module tabs in one sliding row and wraps only the account pills", () => {
    const tabs = rule(".app-fin-tabs");
    expect(tabs).toContain("min-width: 0");
    expect(tabs).toContain("max-width: 100%");
    expect(tabs).toContain("flex-wrap: nowrap");
    expect(tabs).toContain("overflow-x: auto");
    expect(tabs).toContain("scrollbar-width: none");
    expect(tabs).not.toContain("flex-wrap: wrap");
    expect(rule(".app-fin-accounts")).toContain("flex-wrap: wrap");
    expect(rule(".app-fin-accounts")).not.toContain("overflow-x: auto");
    expect(CSS).toMatch(/\.app-fin-tab,\s*\.app-fin-account-pill\s*\{[^}]*min-height: 44px/);
    expect(CSS).toMatch(/\.app-fin-tab,\s*\.app-fin-account-pill\s*\{[^}]*white-space: nowrap/);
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
