import { splitEqual } from "@027apps/owe-no/domain/money.js";

/** One member as the expense form receives it: no email, no kind, no block. */
export interface OweFormMember {
  id: string;
  displayName: string;
  userId: string | null;
  state: "invited" | "active" | "left" | "removed";
}

/** A stored share, as the movement rows expose it. */
export interface StoredShare {
  memberId: string;
  amount_minor: number;
}

/**
 * Who can be charged or pay in a movement. The domain accepts active and
 * invited members (an invitation behaves like a fictitious participant until it
 * accepts), so the form offers exactly those.
 */
export function eligibleMembers(members: readonly OweFormMember[]): OweFormMember[] {
  return members.filter(
    (member) => member.state === "active" || member.state === "invited",
  );
}

/**
 * The payer the new-expense form starts with: the member who is registering it.
 * If the caller has no member row (should not happen in an active group), the
 * first eligible member is the only honest fallback.
 */
export function defaultPayerId(
  members: readonly OweFormMember[],
  userId: string,
): string | null {
  const eligible = eligibleMembers(members);
  return eligible.find((member) => member.userId === userId)?.id ?? eligible[0]?.id ?? null;
}

/** A new expense starts split equally among every eligible member. */
export function defaultParticipantIds(members: readonly OweFormMember[]): string[] {
  return eligibleMembers(members).map((member) => member.id);
}

/**
 * True when the stored shares are exactly the equal split the server would
 * produce from the same participants (`splitEqual` is the single rule). A
 * movement that matches can be saved without amounts and keeps its balances;
 * anything else — an imported exact split, for example — must keep its amounts.
 */
export function isEqualSplit(
  totalMinor: number,
  shares: readonly StoredShare[],
): boolean {
  if (shares.length === 0) return false;
  let equal: Array<{ memberId: string; amount_minor: number }>;
  try {
    equal = splitEqual(
      totalMinor,
      shares.map((share) => share.memberId),
    );
  } catch {
    return false;
  }
  const stored = new Map(shares.map((share) => [share.memberId, share.amount_minor] as const));
  return (
    equal.length === shares.length &&
    equal.every((share) => stored.get(share.memberId) === share.amount_minor)
  );
}
