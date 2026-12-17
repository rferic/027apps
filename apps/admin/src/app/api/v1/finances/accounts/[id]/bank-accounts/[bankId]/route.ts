import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { setBankAccountReminder } from "@027apps/finances/accounts.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const reminderSchema = z
  .object({
    statement_reminder_enabled: z.boolean(),
  })
  .strict();

/**
 * PATCH /api/v1/finances/accounts/{id}/bank-accounts/{bankId} — turns the
 * missing-statement push reminder of one active bank account on or off. Owner
 * or member only; a viewer is forbidden and an archived group or bank account
 * answers conflict.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; bankId: string }> },
) {
  const { id, bankId } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: reminderSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { statement_reminder_enabled: boolean };
      const bankAccount = await setBankAccountReminder(
        finances,
        callerId(ctx.caller),
        id,
        bankId,
        body.statement_reminder_enabled,
      );
      return json({ bank_account: bankAccount });
    },
  );
}
