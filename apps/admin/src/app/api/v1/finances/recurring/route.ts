import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { listRecurring } from "@027apps/finances/recurring.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

const querySchema = z
  .object({
    account_id: z.uuid(),
    include_muted: z.enum(["true", "false", "1", "0"]).optional(),
    bank_account_id: z.uuid().optional(),
  })
  .strict();

/**
 * GET /api/v1/finances/recurring — recurring expenses detected from confirmed
 * movements (or marked recurring) of a group, with average/last amount,
 * monthly/annual cost and estimated next date. Muted series are hidden unless
 * `include_muted=true`; totals always exclude them. Any active member, viewer
 * included, may read.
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
      const includeMuted =
        parsed.data.include_muted === "true" || parsed.data.include_muted === "1";
      const recurring = await listRecurring(finances, callerId(ctx.caller), {
        accountId: parsed.data.account_id,
        includeMuted,
        ...(parsed.data.bank_account_id ? { bankAccountId: parsed.data.bank_account_id } : {}),
      });
      return noStoreJson(recurring);
    },
  );
}
