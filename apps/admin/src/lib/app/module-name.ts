import type { AppModule } from "./types";

/**
 * The module the app has already loaded, by its technical key. The list comes
 * from `/me/modules`, which resolves the instance's public name: screens look
 * the module up here instead of hard-coding the package name.
 */
export function appModuleFor(
  modules: readonly AppModule[],
  key: string,
): AppModule | undefined {
  return modules.find((appModule) => appModule.key === key);
}

/**
 * The name to paint for a module. The factory name is only the last resort
 * (the module is off, or the list did not arrive); once the instance renames
 * it, every surface reads the same resolved name.
 */
export function appModuleName(
  modules: readonly AppModule[],
  key: string,
  factoryName: string,
): string {
  return appModuleFor(modules, key)?.name ?? factoryName;
}
