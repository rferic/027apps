import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { listMovements, type MovementQuery } from "@027apps/finances/movements.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

const filterSchema = z
  .object({
    account_id: z.uuid().optional(),
    bank_account_id: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    concept: z.string().max(120).optional(),
    category: z.string().optional(),
    nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
    recurring: z.enum(["yes", "no"]).optional(),
    cost_type: z.enum(["fixed", "variable"]).optional(),
    beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
    reimbursable: z.enum(["yes", "no", "pending"]).optional(),
    envelope_id: z.uuid().optional(),
    no_envelope: z.enum(["true", "false", "1", "0"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).optional(),
  })
  .strict();

function nullable<T>(value: T | undefined): T | null {
  return value === undefined ? null : value;
}

function assertRange(from: string | undefined, to: string | undefined): void {
  if (from !== undefined && to !== undefined && to < from) {
    throw new DomainError("validation_failed", "to must not be before from");
  }
}

function movementQuery(searchParams: URLSearchParams): MovementQuery {
  const parsed = filterSchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
  }
  const data = parsed.data;
  assertRange(data.from, data.to);
  const categoryKeys = searchParams
    .getAll("category")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  return {
    accountId: nullable(data.account_id),
    bankAccountId: nullable(data.bank_account_id),
    from: nullable(data.from),
    to: nullable(data.to),
    concept: data.concept ?? null,
    categories: categoryKeys.length > 0 ? categoryKeys : null,
    nature: nullable(data.nature),
    recurring: nullable(data.recurring),
    costType: nullable(data.cost_type),
    beneficiary: nullable(data.beneficiary),
    reimbursable: nullable(data.reimbursable),
    envelopeId: nullable(data.envelope_id),
    noEnvelope: data.no_envelope === "true" || data.no_envelope === "1",
    limit: data.limit,
    offset: data.offset,
  };
}

/** GET /api/v1/finances/movements — filtered confirmed movements, newest first. */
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
    async (ctx) =>
      noStoreJson(await listMovements(finances, callerId(ctx.caller), movementQuery(ctx.searchParams))),
  );
}
