/** One member as the expense form receives it: no email, no kind, no block. */
export interface OweFormMember {
  id: string;
  displayName: string;
  userId: string | null;
  state: "invited" | "active" | "left" | "removed";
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
