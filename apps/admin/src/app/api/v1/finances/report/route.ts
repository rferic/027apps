import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { buildReport } from "@027apps/finanzas/report-detail.js";
import { resolveLocale } from "@/lib/locale";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const reportQuerySchema = z
  .object({
    account_id: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
    year: z.coerce.number().int().min(1900).max(9999).optional(),
    group_by: z.enum(["envelope", "category", "beneficiary"]).optional(),
    category: z.string().optional(),
    nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
    recurring: z.enum(["yes", "no"]).optional(),
    cost_type: z.enum(["fixed", "variable"]).optional(),
    beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
    reimbursable: z.enum(["yes", "no", "pending"]).optional(),
    envelope_id: z.uuid().optional(),
    locale: z.string().optional(),
  })
  .strict();

/** GET /api/v1/finances/report — spending report with envelope, category, beneficiary, year and work blocks. */
export async function GET(req: Request) {
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const raw = Object.fromEntries(ctx.searchParams);
      const parsed = reportQuerySchema.safeParse(raw);
      if (!parsed.success) {
        throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
      }
      const categoryKeys = ctx.searchParams
        .getAll("category")
        .flatMap((value) => value.split(","))
        .map((value) => value.trim())
        .filter(Boolean);
      const locale = resolveLocale({
        query: ctx.searchParams.get("locale"),
        acceptLanguage: req.headers.get("accept-language"),
      });
      const report = await buildReport(finanzas, callerId(ctx.caller), {
        accountId: parsed.data.account_id,
        from: parsed.data.from,
        to: parsed.data.to,
        year: parsed.data.year ?? null,
        groupBy: parsed.data.group_by ?? "envelope",
        categoryKeys,
        nature: parsed.data.nature ?? null,
        recurring: parsed.data.recurring ?? null,
        costType: parsed.data.cost_type ?? null,
        beneficiary: parsed.data.beneficiary ?? null,
        reimbursable: parsed.data.reimbursable ?? null,
        envelopeId: parsed.data.envelope_id ?? null,
        locale,
      });
      return json(report);
    },
  );
}
