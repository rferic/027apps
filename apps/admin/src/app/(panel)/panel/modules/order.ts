"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MODULE_KEY } from "@027apps/core/modules/manifest.js";
import { moveModule, type OrderFailureReason } from "@/lib/module-order";
import { requirePanel } from "@/lib/panel-guard";

/**
 * What the arrows report back. Success is silent (the row moves); a failure
 * stays on the page as a small message instead of throwing at the owner.
 */
export interface OrderActionState {
  ok: boolean;
  reason?: OrderFailureReason;
  requestId?: string;
}

/** Both fields cross the wire, so both are validated here. */
const orderSchema = z
  .object({
    key: z.string().max(64).regex(MODULE_KEY),
    direction: z.enum(["up", "down"]),
  })
  .strict();

/**
 * Moves one module one place in the instance catalogue. The panel gate is
 * repeated because a server action is callable outside the page render; the
 * Core guards `modules:manage` again on the in-process route (ADR 0004).
 */
export async function reorderModuleAction(
  _previous: OrderActionState,
  formData: FormData,
): Promise<OrderActionState> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) return { ok: false, reason: "forbidden" };

  const parsed = orderSchema.safeParse({
    key: formData.get("key"),
    direction: formData.get("direction"),
  });
  if (!parsed.success) return { ok: false, reason: "invalid_list" };

  const result = await moveModule(parsed.data.key, parsed.data.direction);
  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason,
      ...(result.requestId ? { requestId: result.requestId } : {}),
    };
  }

  revalidatePath("/panel/modules");
  return { ok: true };
}
