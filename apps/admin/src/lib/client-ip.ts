import {
  clientIpFromHeaders,
  type RequestHeaders,
} from "@027apps/core/api/door.js";

/**
 * The client's address, with the same precedence the API door uses
 * (`requestPlatform` / `clientIpFromHeaders`): on Vercel the platform-owned
 * `x-vercel-forwarded-for` wins; on a self-hosted reverse proxy `x-real-ip`
 * wins and `x-forwarded-for` is the last resort. Pages and server actions must
 * share this helper so a spoofed header cannot rotate a per-IP budget.
 */
export type HeaderReader = RequestHeaders;

export function clientIp(requestHeaders: HeaderReader): string {
  return clientIpFromHeaders(requestHeaders);
}
