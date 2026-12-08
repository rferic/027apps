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
      // Both an expense and a payment can be edited by its author or the
      // creator; the sheet differs by kind, the permission does not.
      editable: movement.created_by === userId || input.group.created_by === userId,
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
