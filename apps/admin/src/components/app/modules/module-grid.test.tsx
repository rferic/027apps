import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppModule } from "@/lib/app/types";
import { ModuleGrid } from "./module-grid";

const OWE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="7"/></svg>';
const TODO_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16v16H4z"/></svg>';

function appModule(overrides: Partial<AppModule> = {}): AppModule {
  return {
    key: "owe-no",
    name: "OweNo",
    version: "1.4.0",
    state: "active",
    actions: [],
    color: "emerald",
    iconSvg: OWE_ICON,
    ...overrides,
  };
}

function render(modules: AppModule[]): string {
  return renderToStaticMarkup(<ModuleGrid modules={modules} />);
}

describe("ModuleGrid", () => {
  it("paints each module's own icon instead of its initial", () => {
    const html = render([appModule(), appModule({ key: "todo", name: "NotNow", color: "indigo", iconSvg: TODO_ICON })]);

    // One masked glyph per module, each carrying its own SVG.
    expect(html.match(/class="app-mod-glyph"/g)).toHaveLength(2);
    expect(html).toContain(encodeURIComponent(OWE_ICON));
    expect(html).toContain(encodeURIComponent(TODO_ICON));
    // The letter tiles the app used to paint are gone: no `O` or `N` on its own.
    expect(html).not.toContain(">O<");
    expect(html).not.toContain(">N<");
  });

  it("falls back to the module's initial when the package has no icon", () => {
    const html = render([appModule({ key: "todo", name: "NotNow", iconSvg: null })]);

    expect(html).not.toContain("data:image/svg+xml");
    expect(html).toContain(">N<");
  });

  it("keeps the euro OweNo is named after when it has no icon, like the app", () => {
    const html = render([appModule({ iconSvg: null })]);

    expect(html).toContain(">€<");
  });

  it("keeps the icon in a fixed box so a long path cannot stretch the card", () => {
    const html = render([appModule()]);

    expect(html).toContain("width:26px");
    expect(html).toContain("height:26px");
  });

  it("paints the tile with the module's theme slot, never a fixed colour", () => {
    const html = render([appModule({ color: "indigo" })]);

    expect(html).toContain("--tile-tone:var(--module-indigo, currentColor)");
  });
});
