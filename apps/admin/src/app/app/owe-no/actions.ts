"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { parseAmountToMinor } from "@/lib/app/format";
import { addOweMovement, updateOweMovement } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";

/**
 * Server actions for the app's OweNo screens. They are public POST endpoints,
 * so each one resolves the cookie session again and validates its fields; the
 * domain re-checks who may write to the group. The browser never calls
 * `/api/v1`: this is the same use-case layer the endpoint uses.
 */

export interface ExpenseFormState {
  status: "idle" | "success" | "error";
  /** Which sheet produced the result: "new" or the edited movement id. */
  key?: string;
}

const expenseSchema = z.object({
  group: z.uuid(),
  movement: z.uuid().optional(),
  description: z.string().trim().min(1).max(200),
  amount: z.string().min(1),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paid_by: z.uuid(),
  participants: z.array(z.uuid()).min(1).max(200),
});

/**
 * Creates or edits an expense. A new expense is split equally among the chosen
 * participants, which is what the form offers; the service distributes the
 * remainder deterministically. `refresh()` re-renders the current route inside
 * the action's own response, so the new row appears without a full page load.
 */
export async function saveExpenseAction(
  _previous: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const user = await requireAppSession();
  const key = String(formData.get("movement") ?? "new");
  const movement = String(formData.get("movement") ?? "");

  const parsed = expenseSchema.safeParse({
    group: formData.get("group"),
    movement: movement === "" ? undefined : movement,
    description: formData.get("description"),
    amount: formData.get("amount"),
    occurred_on: formData.get("occurred_on"),
    paid_by: formData.get("paid_by"),
    participants: formData.getAll("participants").map(String),
  });
  if (!parsed.success) return { status: "error", key };

  const amountMinor = parseAmountToMinor(parsed.data.amount);
  if (amountMinor === null) return { status: "error", key };

  const participants = [...new Set(parsed.data.participants)];
  const input = {
    kind: "expense" as const,
    description: parsed.data.description,
    amount_minor: amountMinor,
    occurred_on: parsed.data.occurred_on,
    paid_by: parsed.data.paid_by,
    participants: participants.map((memberId) => ({ memberId })),
  };

  try {
    if (parsed.data.movement) {
      await updateOweMovement(user.id, parsed.data.group, parsed.data.movement, input);
    } else {
      await addOweMovement(user.id, parsed.data.group, input);
    }
  } catch {
    return { status: "error", key };
  }

  refresh();
  return { status: "success", key };
}
