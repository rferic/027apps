import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The shell's layout contract. A browser test (task 13) will measure 390 px;
 * until then these deterministic checks keep the mockup's metrics from drifting
 * and guarantee the viewport and safe-area rules are present.
 */
const CSS = readFileSync(fileURLToPath(new URL("./app.css", import.meta.url)), "utf8");
const DESIGN_TOKENS = readFileSync(
  fileURLToPath(new URL("../../design-tokens.css", import.meta.url)),
  "utf8",
);

function tokenOf(name: string): string {
  const root = DESIGN_TOKENS.match(/:root\s*\{([^}]*)\}/)?.[1] ?? "";
  const value = root.match(new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{6})`))?.[1];
  if (!value) throw new Error(`--${name} not found in design-tokens.css`);
  return value;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(left: string, right: string): number {
  const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
}

function mix(from: string, to: string, percent: number): string {
  const channels = [1, 3, 5].map((index) => {
    const a = parseInt(from.slice(index, index + 2), 16);
    const b = parseInt(to.slice(index, index + 2), 16);
    return Math.round(a * percent + b * (1 - percent))
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

const rule = (selector: string): RegExp =>
  new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[\\s\\S]*?\\}`);

const block = (selector: string): string => CSS.match(rule(selector))?.[0] ?? "";

describe("app shell CSS", () => {
  it("fills the dynamic viewport and pads every safe area", () => {
    expect(CSS).toContain("100dvh");
    expect(CSS).toContain("env(safe-area-inset-top)");
    expect(CSS).toContain("env(safe-area-inset-right)");
    expect(CSS).toContain("env(safe-area-inset-bottom)");
    expect(CSS).toContain("env(safe-area-inset-left)");
  });

  it("keeps the Material 3 NavigationBar metrics from the mockup", () => {
    expect(CSS.match(rule(".app-tab"))?.[0]).toContain("min-height: 80px");
    const indicator = CSS.match(rule(".app-tab-indicator"))?.[0] ?? "";
    expect(indicator).toContain("width: 64px");
    expect(indicator).toContain("height: 32px");
    expect(indicator).toContain("border-radius: 16px");
    expect(CSS.match(rule(".app-tab-label"))?.[0]).toContain("font-size: 11px");
    expect(CSS).toContain('.app-tab[aria-current="page"]');
    expect(CSS).toMatch(/\.app-tab\[aria-current="page"\]\s*\{\s*color:\s*var\(--accent\)/);
  });

  it("keeps the light gradient wash light enough for AA accent and muted text", () => {
    const frame = CSS.match(rule(".app-frame"))?.[0] ?? "";
    expect(frame).toContain("color-mix(in srgb, var(--accent) 6%, var(--background))");
    const wash = mix(tokenOf("accent"), tokenOf("background"), 0.06);
    expect(contrast(tokenOf("accent"), wash)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokenOf("muted-foreground"), wash)).toBeGreaterThanOrEqual(4.5);
  });

  it("does not let the app scroll sideways", () => {
    expect(CSS.match(rule(".app-frame"))?.[0]).toContain("overflow: hidden");
    expect(CSS.match(rule(".app-column"))?.[0]).toContain("overflow-x: hidden");
    expect(CSS).toContain("minmax(0, 1fr)");
  });

  it("keeps the home card and the module grid from the mockup", () => {
    expect(CSS.match(rule(".app-widget"))?.[0]).toContain("border-radius: 16px");
    expect(CSS.match(rule(".app-widget-value"))?.[0]).toContain("font-size: 30px");

    const grid = CSS.match(rule(".app-mod-grid"))?.[0] ?? "";
    expect(grid).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(grid).toContain("gap: 12px");
  });

  it("masks a module's icon so it follows the theme inside a fixed box", () => {
    const glyph = CSS.match(rule(".app-mod-glyph"))?.[0] ?? "";
    // Painted through the mask's alpha, so the SVG takes the tile's own colour:
    // the same asset works in light and dark, and it can never stretch the card.
    expect(glyph).toContain("background: currentColor");
    expect(glyph).toContain("mask-size: contain");
    expect(glyph).toContain("flex: none");

    for (const selector of [".app-tile", ".app-mod-tile", ".app-action-tile"]) {
      const tile = CSS.match(rule(selector))?.[0] ?? "";
      expect(tile).toContain("var(--tile-tone, var(--accent))");
      expect(tile).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
    expect(CSS.match(rule(".app-mod-grid"))?.[0]).toContain("minmax(0, 1fr)");
  });

  it("keeps the live Modules list on 44 px targets with compact rows from eight modules", () => {
    expect(block(".app-modlist-row")).toContain("min-height: 76px");
    expect(block(".app-modlist-row")).toContain("border-radius: 18px");
    expect(block(".app-modlist--compact .app-modlist-row")).toContain("min-height: 62px");
    expect(block(".app-modlist--compact .app-modlist-row")).toContain("border-radius: 16px");
    expect(block(".app-modlist--compact .app-modlist-tile")).toContain("width: 40px");
    expect(block(".app-modlist-tools")).toContain("position: sticky");
    expect(block(".app-modlist-search input")).toContain("min-height: 44px");
    expect(block(".app-modlist-chip")).toContain("min-height: 44px");
    expect(block(".app-modlist-search-clear")).toContain("width: 44px");
    expect(block(".app-modlist-tile")).toContain("var(--tile-tone, var(--accent))");
    expect(CSS).toContain("app-modlist-status--urgent");
    expect(CSS).not.toMatch(/app-modlist[^{}]*\{[^}]*(left|right):/);
  });

  it("keeps the module card and the FAB metrics from the mockup", () => {
    const card = CSS.match(rule(".app-mod-card"))?.[0] ?? "";
    expect(card).toContain("border-radius: 18px");
    expect(card).toContain("min-height: 146px");

    const fab = CSS.match(rule(".app-fab"))?.[0] ?? "";
    expect(fab).toContain("width: 56px");
    expect(fab).toContain("height: 56px");
    expect(fab).toContain("border-radius: 16px");
  });

  it("keeps every primary target at 44 px or more", () => {
    expect(CSS.match(rule(".app-tab"))?.[0]).toContain("min-height: 80px");
    expect(CSS.match(rule(".app-icon-button"))?.[0]).toContain("width: 44px");
    expect(CSS.match(rule(".app-icon-button"))?.[0]).toContain("height: 44px");
    expect(CSS.match(rule(".app-btn"))?.[0]).toContain("min-height: 44px");
    expect(CSS.match(rule(".app-input"))?.[0]).toContain("min-height: 44px");
    expect(CSS.match(rule(".app-settings-select"))?.[0]).toContain("min-height: 44px");
    expect(CSS.match(rule(".app-todo-task-state"))?.[0]).toContain("min-height: 44px");
  });

  it("shows a visible focus ring instead of removing it", () => {
    const focusRules = CSS.match(/:focus-visible/g) ?? [];
    expect(focusRules.length).toBeGreaterThanOrEqual(20);
    expect(CSS).not.toMatch(/outline:\s*none/);
    expect(CSS).toMatch(/\.app-tab:focus-visible\s*\{[^}]*outline:\s*2px solid/);
    expect(CSS).toMatch(/\.app-btn:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  });

  it("keeps the action sheet's 28 px top radius", () => {
    const sheet = CSS.match(rule(".app-sheet-panel"))?.[0] ?? "";
    expect(sheet).toContain("border-radius: 28px 28px 0 0");
  });

  it("sits the FAB and the sheet clear of the tab bar and the safe area", () => {
    const fab = CSS.match(rule(".app-fab"))?.[0] ?? "";
    expect(fab).toContain("bottom: calc(96px + env(safe-area-inset-bottom))");
    expect(CSS.match(rule(".app-sheet-panel"))?.[0]).toContain("env(safe-area-inset-bottom)");
  });

  it("keeps NotNow's list ring, task card and detail rows from the mockup", () => {
    const ring = CSS.match(rule(".app-todo-ring"))?.[0] ?? "";
    expect(ring).toContain("width: 34px");
    expect(ring).toContain("height: 34px");

    const card = CSS.match(rule(".app-todo-task"))?.[0] ?? "";
    expect(card).toContain("min-height: 76px");
    expect(card).toContain("border-radius: 16px");
    expect(CSS.match(rule(".app-todo-state-form"))?.[0]).toContain("width: 48px");

    // The optional row values wrap inside 390 px instead of scrolling the page.
    expect(CSS.match(rule(".app-todo-task-body"))?.[0]).toContain("min-width: 0");
    expect(CSS.match(rule(".app-todo-kv dd"))?.[0]).toContain("min-width: 0");
  });

  it("keeps NotNow's request card and its 44 px answers", () => {
    const card = CSS.match(rule(".app-request"))?.[0] ?? "";
    expect(card).toContain("border-radius: 14px");
    expect(card).toContain("padding: 12px");
    expect(CSS.match(rule(".app-request-title"))?.[0]).toContain("font-size: 13.5px");
    expect(CSS.match(rule(".app-request-meta"))?.[0]).toContain("font-size: 11.5px");
    expect(CSS.match(rule(".app-request-action"))?.[0]).toContain("min-height: 44px");

    const pill = CSS.match(rule(".app-todo-pill"))?.[0] ?? "";
    expect(pill).toContain("min-height: 44px");
    expect(pill).toContain("border-radius: 14px");
  });

  it("keeps the power podium from the mockup", () => {
    expect(CSS.match(rule(".app-power-title"))?.[0]).toContain("font-size: 26px");
    expect(CSS.match(rule(".app-power-avatar"))?.[0]).toContain("width: 38px");
    expect(CSS.match(rule(".app-power-points"))?.[0]).toContain("font-size: 17px");
    expect(CSS.match(rule(".app-power-bar--1"))?.[0]).toContain("128px");
    expect(CSS.match(rule(".app-power-bar--2"))?.[0]).toContain("100px");
    expect(CSS.match(rule(".app-power-bar--3"))?.[0]).toContain("80px");
  });

  it("keeps the power ranking rows from the mockup", () => {
    const rank = CSS.match(rule(".app-power-rank"))?.[0] ?? "";
    expect(rank).toContain("padding: 10px 12px");
    expect(CSS.match(rule(".app-power-rank-name"))?.[0]).toContain("font-size: 13px");
    expect(CSS.match(rule(".app-power-rank-sub"))?.[0]).toContain("font-size: 10px");
    expect(CSS.match(rule(".app-power-rank-points"))?.[0]).toContain("font-size: 16px");
  });

  it("keeps Ajustes' title, cards and 44 px selects from the mockup", () => {
    expect(CSS.match(rule(".app-settings-page-title"))?.[0]).toContain("font-size: 26px");

    const card = CSS.match(rule(".app-settings-card"))?.[0] ?? "";
    expect(card).toContain("border-radius: 16px");

    const select = CSS.match(rule(".app-settings-select"))?.[0] ?? "";
    expect(select).toContain("min-height: 44px");
    expect(select).toContain("border-radius: 12px");
    // The control never pushes the 390 px frame sideways.
    expect(select).toContain("max-width: 160px");
  });

  it("keeps Papers' cards and rows on semantic tokens with 44 px targets", () => {
    const card = CSS.match(rule(".app-doc-card"))?.[0] ?? "";
    expect(card).toContain("border-radius: 14px");
    expect(card).toContain("background: var(--surface)");
    expect(CSS.match(rule(".app-doc-row-link"))?.[0]).toContain("min-height: 44px");
    const papers = CSS.slice(CSS.indexOf("/* ===== Papers: screens ===== */"));
    expect(papers).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe("PWA Dates calendar", () => {
  it("keeps the mobile agenda rows and the Today link on 44 px targets", () => {
    expect(block(".app-dates-agenda-event")).toContain("min-height: 44px");
    expect(block(".app-dates-agenda-event")).toContain("font-size: 14px");
    expect(block(".app-dates-today-link")).toContain("min-height: 44px");
    expect(block(".app-dates-month-link")).toContain("min-height: 44px");
    expect(block(".app-dates-month-label")).toContain("text-transform: capitalize");
  });

  it("hides the dense grid below tablet width and shows the agenda", () => {
    expect(CSS).toMatch(/@media \(max-width: 639px\)[\s\S]*\.app-dates-weekdays,[\s\S]*\.app-dates-grid\s*\{\s*display: none;/);
    expect(CSS).toMatch(/@media \(max-width: 639px\)[\s\S]*\.app-dates-agenda\s*\{\s*display: flex;/);
  });
});
