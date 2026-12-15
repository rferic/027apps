import type { Locale } from "@027apps/i18n/types.js";
import type { GroupView, MemberView, MovementView } from "@027apps/owe-no/domain/service.js";
import { amountInputValue, formatCalendarDate, formatMoney } from "./format";
import { isEqualSplit } from "./owe-no-form";
import type { Translator } from "./types";

/** One movement already formatted by the server: the client only paints it. */
export interface MovementRow {
  id: string;
  kind: "expense" | "settlement";
  description: string;
  amountLabel: string;
  dateLabel: string;
  payerLabel: string;
  editable: boolean;
  /** Initial values of the edit form, in the request language. */
  amountInput: string;
  occurredOn: string;
  paidById: string;
  participantIds: string[];
  split: "equal" | "exact";
  exactAmounts: Record<string, string>;
  categoryId: string | null;
}

export interface MovementRowsInput {
  group: GroupView;
  members: readonly MemberView[];
  movements: readonly MovementView[];
}

/**
 * The extra pages the activity loaded on top of the server's first slice. After
 * any write the server refresh only repaints that first slice, so the extra
 * pages are dropped: keeping them would prefill an edit with old values or keep
 * a deleted row on screen. `more` mirrors the server's "another page exists".
 */
export interface MovementListState {
  extra: MovementRow[];
  more: boolean;
}

export type MovementListAction =
  | { type: "append"; rows: readonly MovementRow[]; hasMore: boolean }
  | { type: "mutated"; hasMore: boolean };

export function movementListReducer(
  state: MovementListState,
  action: MovementListAction,
): MovementListState {
  if (action.type === "mutated") return { extra: [], more: action.hasMore };
  const seen = new Set(state.extra.map((row) => row.id));
  const appended = action.rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  return { extra: [...state.extra, ...appended], more: action.hasMore };
}

/**
 * The server formats every movement once, so the client paints text only. An
 * exact split (an import, typically) must be prefilled and preserved; only a
 * split that already matches the server's equal rule opens in equal mode,
 * because sending no amounts would reproduce it byte for byte.
 */
export function movementRows(
  input: MovementRowsInput,
  userId: string,
  locale: Locale,
  tr: Translator,
): MovementRow[] {
  const nameById = new Map(
    input.members.map((member) => [member.id, member.display_name] as const),
  );
  // Any active member edits and deletes every movement of an open group; the
  // author and the creator no longer have a special role.
  const editable =
    input.group.role === "active" &&
    !input.group.archived &&
    input.members.some((member) => member.user_id === userId && member.state === "active");
  return input.movements.map((movement) => {
    const equal = isEqualSplit(movement.amount_minor, movement.shares);
    const exactAmounts = equal
      ? {}
      : Object.fromEntries(
          movement.shares.map((share) => [
            share.memberId,
            amountInputValue(share.amount_minor, locale),
          ]),
        );
    return {
      id: movement.id,
      kind: movement.kind,
      description: movement.description,
      amountLabel: formatMoney(movement.amount_minor, movement.currency, locale),
      dateLabel: formatCalendarDate(movement.occurred_on, locale),
      payerLabel: tr("Paid by {name}", { name: nameById.get(movement.paid_by) ?? "" }),
      // Both an expense and a payment can be edited by any active member; the
      // sheet differs by kind, the permission does not.
      editable,
      amountInput: amountInputValue(movement.amount_minor, locale),
      occurredOn: movement.occurred_on,
      paidById: movement.paid_by,
      participantIds: movement.shares.map((share) => share.memberId),
      split: equal ? ("equal" as const) : ("exact" as const),
      exactAmounts,
      categoryId: movement.category_id,
    };
  });
}
