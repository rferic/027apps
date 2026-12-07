import type { AppAction, AppModule } from "./types";

/** Only active modules reach the client: the panel owns the lifecycle. */
export function activeModules(modules: readonly AppModule[]): AppModule[] {
  return modules.filter((candidate) => candidate.state === "active");
}

/** One entry per action key, in the module order the panel fixed. */
export function uniqueActions(modules: readonly AppModule[]): AppAction[] {
  const seen = new Set<string>();
  const actions: AppAction[] = [];
  for (const appModule of modules) {
    for (const action of appModule.actions) {
      if (seen.has(action.key)) continue;
      seen.add(action.key);
      actions.push(action);
    }
  }
  return actions;
}
