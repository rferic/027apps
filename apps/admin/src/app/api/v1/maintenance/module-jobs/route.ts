import { timingSafeEqual } from "node:crypto";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { runDueModuleJobs, TICK_LOOKBACK_MINUTES } from "@027apps/core/modules/jobs.js";
import { runGoogleSyncTick } from "@/lib/dates-google-tick";

/** Room for up to five claimed Google connections inside one cron tick. */
export const maxDuration = 60;

/** Constant-time comparison that never throws on length mismatch. */
function sameToken(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The credential the platform attaches. Vercel signs its cron requests with
 * `CRON_SECRET`; `MAINTENANCE_CRON_SECRET` stays for manual calls and local dev,
 * so one missing variable never turns a working cron into 401/503.
 */
export function cronSecret(): string | undefined {
  return process.env.CRON_SECRET ?? process.env.MAINTENANCE_CRON_SECRET;
}

/**
 * Vercel Cron entry point for module jobs. It does not go through the door on
 * purpose: the caller is a platform cron, not a user or an API key. No secret is
 * echoed and no stack is returned.
 */
export async function GET(req: Request) {
  const secret = cronSecret();
  if (!secret) return new Response(null, { status: 503 });
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!sameToken(token, secret)) return new Response(null, { status: 401 });

  const { settingsDeps, deps } = await getInfra();
  // The scheduler is asked for a tick every 5 minutes, but GitHub honours only
  // a fraction of them: measured on this repository, 53 ticks in 18 days. A
  // 5-minute window therefore misses most slots — the hourly job at :05 never
  // runs when the tick lands at :23. The widest window the dispatcher allows
  // makes a late tick catch up the slots it missed; the per-minute claim keeps
  // every slot running exactly once.
  const result = await runDueModuleJobs(
    { db: settingsDeps.db, withTransaction: runInTransaction },
    new Date(),
    { lookback_minutes: TICK_LOOKBACK_MINUTES },
  );
  // A module job cannot write the Core's outbox (module SQL never references
  // `public`): it returns the notices it wants and the dispatcher enqueues them.
  // Publishing them here is what makes a 5-minute notice a push and not a row
  // waiting for somebody to open the app.
  // Google Calendar sync rides the same 5-minute tick (owner decision 232):
  // each connection is claimed independently so late ticks cannot overlap, and
  // missing OAuth configuration is a silent no-op.
  const google = await runGoogleSyncTick({
    db: settingsDeps.db,
    encryption: settingsDeps.encryption ?? null,
  });
  await deps.afterWrite?.();
  return Response.json({ executed: result.executed, failed: result.failed, google_sync: google });
}
