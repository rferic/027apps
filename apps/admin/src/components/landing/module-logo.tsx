import { readFileSync } from "node:fs";
import { join } from "node:path";
import { modulesRoot } from "@/lib/modules";

export type LandingModuleKey = "owe-no" | "todo";

/** The manifest's branding colour slot, one per module. */
const COLORS: Record<LandingModuleKey, string> = {
  "owe-no": "var(--module-emerald)",
  todo: "var(--module-indigo)",
};

const art = new Map<LandingModuleKey, string>();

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
  let paths = art.get(moduleKey);
  if (paths === undefined) {
    try {
      paths = readFileSync(join(modulesRoot(), moduleKey, "assets/logo.svg"), "utf8")
        .replace(/^[\s\S]*?<svg[^>]*>/, "")
        .replace(/<\/svg>\s*$/, "");
    } catch {
      paths = "";
    }
    art.set(moduleKey, paths);
  }
  if (!paths) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      style={{ color: COLORS[moduleKey], flex: "none" }}
      dangerouslySetInnerHTML={{ __html: paths }}
    />
  );
}
