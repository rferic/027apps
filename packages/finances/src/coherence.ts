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
  /** Optional category key; an internal transfer always carries the transfer nature. */
  category_key?: string | null;
}

/** True when the classification nature is `subscription`. */
export function isSubscriptionNature(
  value: Pick<ClassificationCoherence, "nature">,
): boolean {
  return value.nature === "subscription";
}

/**
 * Enforces the closed-catalogue coherence rules that clients can repair
 * locally: `nature = 'subscription' => recurring = 'yes' && cost_type = 'fixed'`
 * and `category_key = 'internal.transfer' => nature = 'transfer'`. Returns the
 * same reference when the values already satisfy the invariants, and leaves
 * every other classification untouched.
 */
export function normalizeClassificationCoherence<T extends ClassificationCoherence>(
  value: T,
): T {
  const subscription = isSubscriptionNature(value);
  const subscriptionCoherent =
    !subscription || (value.recurring === "yes" && value.cost_type === "fixed");
  const transfer = value.category_key === "internal.transfer";
  const transferCoherent = !transfer || value.nature === "transfer";
  if (subscriptionCoherent && transferCoherent) return value;
  return {
    ...value,
    ...(subscription ? { recurring: "yes", cost_type: "fixed" } : {}),
    ...(transfer ? { nature: "transfer" } : {}),
  };
}
