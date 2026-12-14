import { routeOf, withDoor } from "@027apps/core/api/door.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { DomainError } from "@027apps/core/errors.js";
import type { Caller, JsonValue } from "@027apps/core/api/types.js";
import type { FinanzasDeps } from "@027apps/finanzas/service.js";

/** Finances speaks through the door with its own module scopes, never Core roles. */
export async function finanzasDeps(): Promise<{
  door: Parameters<typeof withDoor>[2];
  auth: Parameters<typeof withDoor>[1]["auth"];
  finanzas: FinanzasDeps;
  callerId: (caller: Caller) => string;
}> {
  const { deps, auth, settingsDeps } = await getInfra();
  return {
    door: deps,
    auth,
    finanzas: { db: settingsDeps.db, withTransaction: runInTransaction },
    callerId(caller) {
      if (caller.kind === "session" || caller.kind === "delegated" || caller.kind === "oauth") {
        return caller.userId;
      }
      throw new DomainError("insufficient_scope");
    },
  };
}

/** Plain JSON at the door boundary. */
export function json<T>(value: T): JsonValue {
  return value as unknown as JsonValue;
}

export { routeOf };
