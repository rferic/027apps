import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { listBudgets } from "@027apps/finances/budgets.js";
import { financesDeps, noStoreJson, readInstanceTimeZone, routeOf } from "@/lib/finances";

const querySchema = z
  .object({
    account_id: z.uuid(),
    month: z.string().optional(),
    bank_account_id: z.uuid().optional(),
  })
  .strict();

/**
 * GET /api/v1/finances/budgets — configured monthly budgets of a group with
 * their progress for a calendar month (default: current month in the instance
 * time zone). Any active member, viewer included, may read.
 */
export async function GET(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const raw = Object.fromEntries(ctx.searchParams);
      const parsed = querySchema.safeParse(raw);
      if (!parsed.success) {
        throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
      }
      const timeZone = await readInstanceTimeZone(finances.db);
      const budgets = await listBudgets(finances, callerId(ctx.caller), {
        accountId: parsed.data.account_id,
        ...(parsed.data.month ? { month: parsed.data.month } : {}),
        ...(parsed.data.bank_account_id ? { bankAccountId: parsed.data.bank_account_id } : {}),
        timeZone,
      });
      return noStoreJson(budgets);
    },
  );
}
