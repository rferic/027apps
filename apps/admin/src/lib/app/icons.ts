import { readModuleIcon } from "@027apps/core/modules/service.js";
import { moduleRoot, readModuleFile } from "@/lib/modules";

/**
 * A module's branded icon for the `/app` screens that paint it outside the
 * catalogue: the same use case the icon endpoint serves, read straight from the
 * trusted package so the page renders in one request instead of the browser
 * asking for an authenticated image.
 */
export function loadModuleIcon(key: string): Promise<{ color: string; svg: string | null }> {
  return readModuleIcon({ readFile: readModuleFile, moduleRoot }, key);
}
