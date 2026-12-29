import { getInfra, runInTransaction } from "@/lib/api/door";
import { loadModuleManifest, moduleRoot, modulesRoot, readModuleFile } from "@/lib/modules";
import { discoverModulePackages } from "@027apps/core/modules/packages.js";
import type { ModulesRouteDeps } from "@027apps/core/modules/api.js";

/** Shared module route dependencies: door, trusted manifest loader and DB ports. */
export async function modulesRouteDeps(): Promise<ModulesRouteDeps> {
  const { deps, auth, settingsDeps } = await getInfra();
  return {
    door: deps,
    auth,
    manifest: loadModuleManifest,
    packages: () => discoverModulePackages(modulesRoot()),
    modules: {
      db: settingsDeps.db,
      withTransaction: runInTransaction,
      readFile: readModuleFile,
      moduleRoot,
      ...(settingsDeps.encryption ? { encryption: settingsDeps.encryption } : {}),
    },
  };
}
