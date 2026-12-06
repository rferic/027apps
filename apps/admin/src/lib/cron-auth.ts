import { timingSafeEqual } from "node:crypto";

/** The token Vercel Cron or a manual dispatch sends. Never echoed. */
export function cronSecret(): string | undefined {
  return process.env.CRON_SECRET || process.env.MAINTENANCE_CRON_SECRET;
}

/** Constant-time comparison that never throws on length mismatch. */
export function sameToken(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reads the bearer token and answers 401/503 without leaking configuration. */
export function authorizeCron(req: Request): Response | null {
  const secret = cronSecret();
  if (!secret) return new Response(null, { status: 503 });
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!sameToken(token, secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}
