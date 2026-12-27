import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { ENVELOPE_COLOR_SLOTS, createEnvelope, updateEnvelope } from "@027apps/finances/envelopes.js";
import { listImportOptions } from "@027apps/finances/movements.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const colorSlotSchema = z.enum(ENVELOPE_COLOR_SLOTS);

const createEnvelopeSchema = z
  .object({
    account_id: z.uuid(),
    name: z.string().trim().min(1).max(60),
    color_slot: colorSlotSchema.optional(),
  })
  .strict();

const updateEnvelopeSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(60).optional(),
    color_slot: colorSlotSchema.optional(),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.color_slot !== undefined, {
    message: "At least one envelope field is required",
  });

function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (key === "") throw new DomainError("validation_failed", "Idempotency-Key header is required");
  return key;
}

/** GET /api/v1/finances/envelopes — active report envelopes visible to the caller. */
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
    async (ctx) => json({ envelopes: (await listImportOptions(finances, callerId(ctx.caller))).envelopes }),
  );
}

/** POST /api/v1/finances/envelopes — create a report envelope (owner or member). */
export async function POST(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: createEnvelopeSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = requireIdempotencyKey(req);
      const body = ctx.body as z.output<typeof createEnvelopeSchema>;
      const envelope = await createEnvelope(finances, callerId(ctx.caller), body, {
        idempotencyKey,
      });
      return { status: 201, body: json({ envelope }) };
    },
  );
}

/** PATCH /api/v1/finances/envelopes — edit a report envelope's name and/or colour. */
export async function PATCH(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: updateEnvelopeSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = requireIdempotencyKey(req);
      const body = ctx.body as z.output<typeof updateEnvelopeSchema>;
      const envelope = await updateEnvelope(finances, callerId(ctx.caller), body, {
        idempotencyKey,
      });
      return json({ envelope });
    },
  );
}
