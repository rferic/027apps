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

/** One category the expense form offers. */
export interface OweCategoryOption {
  id: string;
  name: string;
}

/**
 * Case- and accent-insensitive text for the category and account searches:
 * `telefono` finds `Teléfono`, like the Android app's `foldCategorySearch`.
 */
export function foldSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
}

/** Categories whose name contains the query; a blank query keeps them all. */
export function filterCategories(
  categories: readonly OweCategoryOption[],
  query: string,
): OweCategoryOption[] {
  const wanted = foldSearchText(query.trim());
  if (wanted === "") return [...categories];
  return categories.filter((category) => foldSearchText(category.name).includes(wanted));
}

/**
 * A category created from the expense sheet is appended to the list and
 * returned as the chosen id, so the new value is already selected when the
 * sheet re-renders instead of being a write the owner cannot see.
 */
export function chooseCreatedCategory(
  categories: readonly OweCategoryOption[],
  created: OweCategoryOption,
): { categories: OweCategoryOption[]; categoryId: string } {
  const exists = categories.some((category) => category.id === created.id);
  return {
    categories: exists ? [...categories] : [...categories, created],
    categoryId: created.id,
  };
}

/**
 * Inserts an emoji where the caret is (or replaces the selection) without
 * moving the rest of the text. Shared by the group title and the expense
 * description, like the app's `insertAtSelection`.
 */
export function insertEmojiAtSelection(
  text: string,
  emoji: string,
  selectionStart: number | null,
  selectionEnd: number | null,
): { text: string; caret: number } {
  const start = Math.min(Math.max(selectionStart ?? text.length, 0), text.length);
  const end = Math.min(Math.max(selectionEnd ?? start, start), text.length);
  const next = text.slice(0, start) + emoji + text.slice(end);
  return { text: next, caret: start + emoji.length };
}

/**
 * Who can be charged or pay in a movement. The app's expense dialog only offers
 * active members (`OweNoScreen.kt`), so an invited account that has not accepted
 * never lands in the default split, and neither does a member who left, was
 * removed or is blocked. The domain still accepts an invited member when a
 * caller sends one; the form simply does not propose it.
 */
export function expenseMembers(members: readonly OweFormMember[]): OweFormMember[] {
  return members.filter((member) => member.state === "active");
}

/**
 * The payer the new-expense form starts with: the member who is registering it.
 * If the caller has no member row (should not happen in an active group), the
 * first active member is the only honest fallback.
 */
export function defaultPayerId(
  members: readonly OweFormMember[],
  userId: string,
): string | null {
  const active = expenseMembers(members);
  return active.find((member) => member.userId === userId)?.id ?? active[0]?.id ?? null;
}

/** A new expense starts split equally among the active members, like the app. */
export function defaultParticipantIds(members: readonly OweFormMember[]): string[] {
  return expenseMembers(members).map((member) => member.id);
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
