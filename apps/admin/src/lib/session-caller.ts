import { DomainError } from "@027apps/core/errors.js";
import type { Caller } from "@027apps/core/api/types.js";

/**
 * Panel actions are session-only. A service or delegated API key can carry
 * `settings:write` for other routes, but it must never claim a backup, restore
 * a database or read the runbook; a leaked key would otherwise wipe prod.
 */
export function requireSessionCaller(caller: Caller): void {
  if (caller.kind !== "session") throw new DomainError("insufficient_scope");
}
