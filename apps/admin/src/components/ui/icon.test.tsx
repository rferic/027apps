import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, iconPath, type IconName } from "@027apps/core/icons";
import { CategoryGlyph as DatesGlyph } from "@027apps/dates/admin/components/category-style";
import { CategoryGlyph as PapersGlyph } from "@027apps/papers/admin/components/category-style";
import { Icon } from "./icon";

const REGISTRY_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../../packages/core/src/icons/registry.json",
);
const REGISTRY = JSON.parse(readFileSync(REGISTRY_PATH, "utf8")) as {
  name: string;
  path: string;
}[];

function renderedPath(html: string): string {
  const match = /<path d="([^"]+)"/.exec(html);
  expect(match, html).not.toBeNull();
  return match![1]!;
}

describe("shared Icon component", () => {
  it("paints the exact registry path for every shared icon name", () => {
    expect(REGISTRY.map((entry) => entry.name)).toEqual([...ICON_NAMES]);
    for (const entry of REGISTRY) {
      const html = renderToStaticMarkup(<Icon name={entry.name} />);
      expect(html, entry.name).toContain('viewBox="0 0 24 24"');
      expect(html, entry.name).toContain('aria-hidden="true"');
      expect(html, entry.name).toContain('fill="currentColor"');
      expect(renderedPath(html), entry.name).toBe(entry.path);
      expect(iconPath(entry.name as IconName), entry.name).toBe(entry.path);
    }
  });

  it("applies the requested size, colour class and accessible title", () => {
    const html = renderToStaticMarkup(
      <Icon name="routines-cycle" size={28} className="text-module-amber" title="Routines" />,
    );
    expect(html).toContain('width="28"');
    expect(html).toContain('height="28"');
    expect(html).toContain("text-module-amber");
    expect(html).toContain('role="img"');
    expect(html).toContain("<title>Routines</title>");
    expect(html).not.toContain('aria-hidden="true"');
  });

  it("resolves the nine Routines icons through the shared registry", () => {
    for (const name of [
      "routines-cycle",
      "pill",
      "baby",
      "droplet",
      "home",
      "utensils",
      "dumbbell",
      "paw",
      "tag",
    ] satisfies IconName[]) {
      expect(ICON_NAMES).toContain(name);
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(renderedPath(html)).toBe(iconPath(name));
    }
  });

  it("falls back to the neutral shapes glyph for unknown names", () => {
    const html = renderToStaticMarkup(<Icon name="unknown-icon" />);
    expect(renderedPath(html)).toBe(iconPath("shapes"));
  });

  it("paints the same registry path in Dates and Papers chips and glyphs", () => {
    const dates = renderToStaticMarkup(<DatesGlyph icon="stethoscope" />);
    expect(renderedPath(dates)).toBe(iconPath("stethoscope"));
    const papers = renderToStaticMarkup(<PapersGlyph icon="passport" />);
    expect(renderedPath(papers)).toBe(iconPath("passport"));
  });
});
