import { APP_SCOPE, APP_START_URL } from "./constants";

/**
 * Registration is a `/app` concern, never a site-wide one: the landing, the
 * panel and the invitation pages render no registrar and must keep working as
 * plain web pages.
 *
 * The check is segment-aware (`/app` or `/app/...`), not a raw prefix: the
 * scope has no trailing slash, so `/application` must not register the worker.
 */
export function shouldRegisterServiceWorker(pathname: string): boolean {
  return pathname === APP_START_URL || pathname.startsWith(`${APP_SCOPE}/`);
}

/**
 * A registration of our worker at any scope other than the current one. Early
 * builds registered `/app/sw.js` with the default `/app/` scope; a worker
 * cannot change its scope, so that registration would keep shadowing the new,
 * wider one (browsers pick the longest matching scope). The registrar drops it
 * before registering the current scope.
 */
export function isSupersededAppRegistration(input: {
  scope: string;
  scriptUrls: readonly (string | null | undefined)[];
  origin: string;
  appScope: string;
  serviceWorkerPath: string;
}): boolean {
  const expectedWorker = new URL(input.serviceWorkerPath, input.origin).href;
  const expectedScope = new URL(input.appScope, input.origin).href;
  if (!input.scriptUrls.some((url) => url === expectedWorker)) return false;
  return input.scope !== expectedScope;
}
