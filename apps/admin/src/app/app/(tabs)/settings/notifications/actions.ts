"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { parseWebPushSubscription } from "@027apps/core/push/web-push.js";
import { requireAppSession } from "@/lib/app/session";
import { subscribeWebPushDevice, unsubscribeWebPushDevice } from "@/lib/app/settings";
import { appWriteBlock } from "@/lib/app/write-guard";

/**
 * Server actions for the browser's own Web Push subscription. The browser never
 * calls `/api/v1`: the server resolves the cookie session, validates the
 * subscription it receives and stores or revokes the device through the Core.
 * A subscription the browser refused to create (no permission) never reaches
 * this action, and a malformed one is refused before any use case runs.
 */

export interface WebPushActionResult {
  ok: boolean;
}

const endpointSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname.length > 0;
    } catch {
      return false;
    }
  });

export async function subscribeWebPushAction(subscription: unknown): Promise<WebPushActionResult> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { ok: false };
  const parsed = parseWebPushSubscription(subscription);
  if (!parsed) return { ok: false };

  try {
    await subscribeWebPushDevice(user, parsed);
  } catch {
    return { ok: false };
  }
  refresh();
  return { ok: true };
}

export async function unsubscribeWebPushAction(endpoint: string): Promise<WebPushActionResult> {
  const user = await requireAppSession();
  if (await appWriteBlock(user.id)) return { ok: false };
  const parsed = endpointSchema.safeParse(endpoint);
  if (!parsed.success) return { ok: false };

  try {
    await unsubscribeWebPushDevice(user, parsed.data);
  } catch {
    return { ok: false };
  }
  refresh();
  return { ok: true };
}
