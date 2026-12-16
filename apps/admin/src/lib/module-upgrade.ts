import type { MutationFailure, MutationResult } from "@/lib/mutation-result";

export type UpgradeOutcome =
  | { kind: "success" }
  | { kind: "error"; failure: MutationFailure };

/**
 * The Core treats a repeated upgrade of the installed version as a no-op
 * (200). A 409 `not_newer` can still arrive from a stale panel whose package
 * is older than the installed copy: refreshing is the right answer there too,
 * never a misleading conflict message.
 */
export function upgradeOutcome(result: MutationResult): UpgradeOutcome {
  if (result.ok) return { kind: "success" };
  if (result.code === "conflict" && result.details?.code === "not_newer") {
    return { kind: "success" };
  }
  return { kind: "error", failure: result };
}

/** One upgrade at a time; success refreshes the server-rendered view. */
export async function runModuleUpgrade(
  gate: { current: boolean },
  options: {
    moduleKey: string;
    mutate: (key: string) => Promise<MutationResult>;
    refresh: () => void;
    onFailure: (failure: MutationFailure) => void;
  },
): Promise<void> {
  if (gate.current) return;
  gate.current = true;
  try {
    const outcome = upgradeOutcome(await options.mutate(options.moduleKey));
    if (outcome.kind === "success") options.refresh();
    else options.onFailure(outcome.failure);
  } finally {
    gate.current = false;
  }
}
