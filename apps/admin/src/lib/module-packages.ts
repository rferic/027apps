import {
  discoverModulePackages,
  type ModulePackage as CoreModulePackage,
  type ModulePackageReason,
} from "@027apps/core/modules/packages.js";
import { modulesRoot } from "@/lib/modules";

/** Why a package cannot be offered: the Core would reject it anyway. */
export type { ModulePackageReason };

/**
 * Listing metadata only: no absolute path and no manifest content leaves this
 * module. The panel's installer page only renders the listing fields, so the
 * Core's `branding` and `digest` (which the app's picker consumes) stay out.
 */
export type ModulePackage = Omit<CoreModulePackage, "branding" | "digest">;

/**
 * Trusted packages present under `MODULES_ROOT`, discovered and validated by the
 * Core so the panel, the installer and the app share one catalogue.
 */
export async function listModulePackages(): Promise<ModulePackage[]> {
  const packages = await discoverModulePackages(modulesRoot());
  return packages.map(({ id, key, name, version, description, valid, reason }) => ({
    id,
    key,
    name,
    version,
    description,
    valid,
    ...(reason ? { reason } : {}),
  }));
}
