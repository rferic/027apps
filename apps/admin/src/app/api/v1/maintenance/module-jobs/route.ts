import { timingSafeEqual } from "node:crypto";
import { getInfra, runInTransaction } from "@/lib/api/door";
import { runDueModuleJobs } from "@027apps/core/modules/jobs.js";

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
  // The scheduler ticks every 5 minutes, so evaluate the same window: a job due
  // at :00 still runs when the tick lands at :05. The per-minute claim dedupes.
  const result = await runDueModuleJobs(
    { db: settingsDeps.db, withTransaction: runInTransaction },
    new Date(),
    { lookback_minutes: 5 },
  );
  // A module job cannot write the Core's outbox (module SQL never references
  // `public`): it returns the notices it wants and the dispatcher enqueues them.
  // Publishing them here is what makes a 5-minute notice a push and not a row
  // waiting for somebody to open the app.
  await deps.afterWrite?.();
  return Response.json({ executed: result.executed, failed: result.failed });
}
