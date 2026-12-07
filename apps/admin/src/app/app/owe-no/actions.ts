"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { parseAmountToMinor, parseShareToMinor } from "@/lib/app/format";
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
  split: z.enum(["equal", "exact"]),
  participants: z.array(z.uuid()).min(1).max(200),
});

/** An empty exact field means this participant takes no part of the amount. */
function exactShare(raw: FormDataEntryValue | null): number | null {
  if (typeof raw === "string" && raw.trim() === "") return 0;
  return parseShareToMinor(raw);
}

/**
 * Every selected participant with its exact amount, or `null` when one does
 * not parse or the shares do not add up to the total. The caller refuses the
 * save before the domain sees it.
 */
function exactSharesFor(
  participants: readonly string[],
  formData: FormData,
  totalMinor: number,
): Array<{ memberId: string; amount_minor: number }> | null {
  const exact = participants.map((memberId) => {
    const amount = exactShare(formData.get(`exact_${memberId}`));
    return amount === null ? null : { memberId, amount_minor: amount };
  });
  if (exact.some((share) => share === null)) return null;
  const shares = exact as Array<{ memberId: string; amount_minor: number }>;
  const sum = shares.reduce((total, share) => total + share.amount_minor, 0);
  return sum === totalMinor ? shares : null;
}

/** Equal mode sends participants only; the service splits deterministically. */
function sharesFor(
  split: "equal" | "exact",
  participants: readonly string[],
  formData: FormData,
  totalMinor: number,
): Array<{ memberId: string; amount_minor?: number }> | null {
  if (split === "exact") return exactSharesFor(participants, formData, totalMinor);
  return participants.map((memberId) => ({ memberId }));
}

/** The sheet's own key, so an error lands in the form that produced it. */
function formKey(formData: FormData): string {
  const movement = String(formData.get("movement") ?? "");
  return movement === "" ? "new" : movement;
}

type ParsedExpense = {
  key: string;
  data: z.infer<typeof expenseSchema>;
};

function parseExpense(formData: FormData): ParsedExpense | null {
  const key = formKey(formData);
  const movement = key === "new" ? "" : key;
  const parsed = expenseSchema.safeParse({
    group: formData.get("group"),
    movement: movement === "" ? undefined : movement,
    description: formData.get("description"),
    amount: formData.get("amount"),
    occurred_on: formData.get("occurred_on"),
    paid_by: formData.get("paid_by"),
    split: formData.get("split") ?? "equal",
    participants: formData.getAll("participants").map(String),
  });
  if (!parsed.success) return null;
  return { key, data: parsed.data };
}

/**
 * Creates or edits an expense. Equal mode sends the participants only and lets
 * the service split deterministically; exact mode sends every share and keeps
 * an imported distribution intact. `refresh()` re-renders the current route
 * inside the action's own response, so the new row appears without a full page
 * load.
 */
export async function saveExpenseAction(
  _previous: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const user = await requireAppSession();
  const parsed = parseExpense(formData);
  if (!parsed) return { status: "error", key: formKey(formData) };

  const amountMinor = parseAmountToMinor(parsed.data.amount);
  if (amountMinor === null) return { status: "error", key: parsed.key };

  const participants = [...new Set(parsed.data.participants)];
  const shares = sharesFor(parsed.data.split, participants, formData, amountMinor);
  if (!shares) return { status: "error", key: parsed.key };

  const input = {
    // The sheet only creates or edits expenses; a settlement is never split here.
    kind: "expense" as const,
    description: parsed.data.description,
    amount_minor: amountMinor,
    occurred_on: parsed.data.occurred_on,
    paid_by: parsed.data.paid_by,
    participants: shares,
  };

  try {
    if (parsed.data.movement) {
      await updateOweMovement(user.id, parsed.data.group, parsed.data.movement, input);
    } else {
      await addOweMovement(user.id, parsed.data.group, input);
    }
  } catch {
    return { status: "error", key: parsed.key };
  }

  refresh();
  return { status: "success", key: parsed.key };
}
