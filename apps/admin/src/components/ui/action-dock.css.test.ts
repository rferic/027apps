import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const GLOBALS = readFileSync(
  fileURLToPath(new URL("../../app/globals.css", import.meta.url)),
  "utf8",
);
const APP_CSS = readFileSync(
  fileURLToPath(new URL("../../app/app/app.css", import.meta.url)),
  "utf8",
);

const block = (css: string, selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{[\\s\\S]*?\\}`).exec(css)?.[0] ?? "";
};

describe("action dock CSS contract", () => {
  it("keeps the shared dock sticky, bordered and clear of the safe area", () => {
    const dock = block(GLOBALS, ".action-dock");
    expect(dock).toContain("position: sticky");
    expect(dock).toContain("bottom: 0");
    expect(dock).toContain("border-top: 1px solid var(--border)");
    expect(dock).toContain("background: color-mix(in srgb, var(--surface)");
    expect(dock).toContain("env(safe-area-inset-bottom");
    expect(dock).toContain("min-width: 0");
  });

  it("aligns the action group to the end with the standard 8 px gap and 44 px targets", () => {
    const actions = block(GLOBALS, ".action-dock__actions");
    expect(actions).toContain("justify-content: flex-end");
    expect(actions).toContain("gap: 0.5rem");
    expect(GLOBALS).toContain("min-height: 2.75rem");
    const dialog = block(GLOBALS, ".action-dialog-actions");
    expect(dialog).toContain("justify-content: flex-end");
    expect(dialog).toContain("gap: 0.5rem");
  });

  it("keeps the format card dock full-bleed and the PWA dock fixed above the tab bar", () => {
    expect(block(GLOBALS, ".action-dock--card")).toContain("margin: 0.75rem -1rem -1rem");
    const pwa = block(APP_CSS, ".app-tabs-layout .action-dock");
    expect(pwa).toContain("position: fixed");
    expect(pwa).toContain("bottom: calc(80px + env(safe-area-inset-bottom, 0px))");
    expect(pwa).toContain("width: min(100vw, 430px)");
    expect(APP_CSS).toContain(".app-btn--text");
    expect(APP_CSS).toContain(".app-btn--danger-soft");
  });
});
