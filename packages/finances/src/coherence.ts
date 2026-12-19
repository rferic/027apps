/**
 * Classification coherence (spec §5.2): a subscription is always recurring
 * (`yes`) and fixed cost (`fixed`). The stored domain values stay untouched
 * (`one_off`, `subscription`, ...); every UI, AI proposal and confirmation
 * normalises the three related attributes through this pure helper so no
 * contradictory state ("subscription + not recurring + variable") can exist.
 */

export interface ClassificationCoherence {
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
}

/** True when the classification nature is `subscription`. */
export function isSubscriptionNature(
  value: Pick<ClassificationCoherence, "nature">,
): boolean {
  return value.nature === "subscription";
}

/**
 * Enforces `nature = 'subscription' => recurring = 'yes' && cost_type = 'fixed'`.
 * Returns the same reference when the values already satisfy the invariant,
 * and leaves every non-subscription classification untouched.
 */
export function normalizeClassificationCoherence<T extends ClassificationCoherence>(
  value: T,
): T {
  if (!isSubscriptionNature(value)) return value;
  if (value.recurring === "yes" && value.cost_type === "fixed") return value;
  return { ...value, recurring: "yes", cost_type: "fixed" };
}
