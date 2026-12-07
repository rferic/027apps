import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The shell's layout contract. A browser test (task 13) will measure 390 px;
 * until then these deterministic checks keep the mockup's metrics from drifting
 * and guarantee the viewport and safe-area rules are present.
 */
const CSS = readFileSync(fileURLToPath(new URL("./app.css", import.meta.url)), "utf8");

const rule = (selector: string): RegExp =>
  new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[\\s\\S]*?\\}`);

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

  it("does not let the app scroll sideways", () => {
    expect(CSS.match(rule(".app-frame"))?.[0]).toContain("overflow: hidden");
    expect(CSS.match(rule(".app-column"))?.[0]).toContain("overflow-x: hidden");
    expect(CSS).toContain("minmax(0, 1fr)");
  });
});
