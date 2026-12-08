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

/**
 * Where an action opens, by the screen the manifest names: the module's own
 * form when the web has it, its root otherwise. `AppRoot.kt` maps the same two
 * screens to the same forms; a screen the web does not know yet opens the
 * module instead of failing.
 */
export function actionHref(action: AppAction): string {
  switch (action.screen) {
    case "new_task":
      return "/app/todo/new";
    case "owe_expense":
    case "owe_movement":
      return "/app/owe-no?new=expense";
    default:
      return `/app/${action.moduleKey}`;
  }
}
