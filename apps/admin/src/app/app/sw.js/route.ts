import { APP_SCOPE } from "@/lib/pwa/constants";
import { serviceWorkerSource } from "@/lib/pwa/service-worker";

/**
 * GET /app/sw.js
 *
 * The shell worker. It is served from `/app`, so its default scope is `/app/`;
 * the header below widens it to `/app` so the worker also controls the app page
 * itself (the canonical route, which Next never serves with a trailing slash).
 * `no-cache` lets the browser notice a new version on every update check; the
 * worker itself waits until the user confirms.
 */
export function GET(): Response {
  return new Response(serviceWorkerSource(), {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": APP_SCOPE,
    },
  });
}
