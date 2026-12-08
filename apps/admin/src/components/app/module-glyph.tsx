import type { CSSProperties } from "react";
import type { AppModule } from "@/lib/app/types";

/**
 * A module's branded tone: the manifest's colour slot through the token that
 * carries its `light-dark()` pair, so the same tile works in both themes. No
 * slot means the surrounding text colour, never a hardcoded one.
 */
export function moduleTone(color: string | undefined): string {
  return color ? `var(--module-${color}, currentColor)` : "currentColor";
}

/** The tone as the tile's `--tile-tone`, which the app's tile rules read. */
export function moduleToneStyle(color: string | undefined): CSSProperties {
  return color ? ({ "--tile-tone": moduleTone(color) } as CSSProperties) : {};
}

/**
 * A module's tile when it ships no icon: the euro OweNo is named after, else
 * the module's initial. The same substitute the Android launcher paints, so a
 * package without art never leaves an empty square.
 */
export function moduleFallback(appModule: Pick<AppModule, "key" | "name">): string {
  if (appModule.key.startsWith("owe")) return "€";
  return Array.from(appModule.name.trim())[0]?.toUpperCase() ?? "•";
}

/**
 * The module's own icon, painted as a CSS mask so the monochrome SVG takes the
 * tile's colour (`currentColor`) instead of shipping its own fill. The markup
 * never reaches the DOM as HTML, which is what keeps a module from running
 * script in the app; the SVG comes with the server render, so a PWA tile needs
 * no second request. A module without an icon renders nothing: the tile keeps
 * its initial.
 */
export function ModuleGlyph({ svg, size }: { svg: string | null; size: number }) {
  if (!svg) return null;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  return (
    <span
      aria-hidden="true"
      className="app-mod-glyph"
      style={{
        width: size,
        height: size,
        maskImage: url,
        WebkitMaskImage: url,
      }}
    />
  );
}
