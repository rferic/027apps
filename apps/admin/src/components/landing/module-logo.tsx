import { readFileSync } from "node:fs";
import { join } from "node:path";
import { modulesRoot } from "@/lib/modules";
import type { LandingModuleKey } from "@/lib/landing-content";

export type { LandingModuleKey };

/** The manifest's branding colour slot, one per module. */
const COLORS: Record<LandingModuleKey, string> = {
  "owe-no": "var(--module-emerald)",
  todo: "var(--module-indigo)",
  finances: "var(--module-graphite)",
  dates: "var(--module-fuchsia)",
  papers: "var(--module-cyan)",
  routines: "var(--module-amber)",
};

/** The CSS colour variable of a module's branding slot. */
export function moduleColor(moduleKey: LandingModuleKey): string {
  return COLORS[moduleKey];
}

const art = new Map<LandingModuleKey, string>();

export interface ModuleLogoMarkup {
  /** The inner SVG of the module's package logo. */
  markup: string;
  /** The manifest branding colour slot. */
  color: string;
}

/**
 * The module's own mark as serializable data, for client components that
 * cannot import this server-only file. It reads the package once and caches
 * it; a missing file returns null so a logo never breaks the public page.
 */
export function moduleLogoMarkup(moduleKey: LandingModuleKey): ModuleLogoMarkup | null {
  let paths = art.get(moduleKey);
  if (paths === undefined) {
    try {
      paths = readFileSync(join(modulesRoot(), moduleKey, "assets/logo.svg"), "utf8")
        .replace(/^[\s\S]*?<svg[^>]*>/, "")
        .replace(/<\/svg>\s*$/, "");
    } catch {
      try {
        // A package that ships only its branding icon falls back to it.
        paths = readFileSync(join(modulesRoot(), moduleKey, "assets/icon.svg"), "utf8")
          .replace(/^[\s\S]*?<svg[^>]*>/, "")
          .replace(/<\/svg>\s*$/, "");
      } catch {
        paths = "";
      }
    }
    art.set(moduleKey, paths);
  }
  if (!paths) return null;
  return { markup: paths, color: COLORS[moduleKey] };
}

/**
 * The module's own two-tone mark, read from its package (`assets/logo.svg`,
 * the file the manifest brands the module with) and tinted with its colour
 * slot. Reading it instead of copying the paths keeps one source of truth.
 * A missing file renders nothing: a logo never breaks the public page.
 */
export function ModuleLogo({
  moduleKey,
  size = 18,
}: {
  moduleKey: LandingModuleKey;
  size?: number;
}) {
  const logo = moduleLogoMarkup(moduleKey);
  if (!logo) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      style={{ color: logo.color, flex: "none" }}
      dangerouslySetInnerHTML={{ __html: logo.markup }}
    />
  );
}
