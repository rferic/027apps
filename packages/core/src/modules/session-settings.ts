import type { QueryClient } from "../api/rate-limit-storage";

/**
 * Restores the settings a module call changes. `set local` outlives a released
 * savepoint, so a caller that shares the transaction would keep resolving module
 * tables after a widget or a job ran. An aborted transaction already rolled the
 * settings back, so a failed reset is harmless and must never mask the real error.
 */
export async function resetSessionSettings(db: QueryClient): Promise<void> {
  const statements = [
    "reset statement_timeout",
    "reset search_path",
    "select set_config('app.module_settings', '', true)",
    "select set_config('app.instance_timezone', '', true)",
  ];
  for (const statement of statements) {
    try {
      await db.query(statement);
    } catch {
      // The transaction is already aborted: there is nothing to restore.
    }
  }
}
