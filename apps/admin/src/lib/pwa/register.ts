import { APP_SCOPE, APP_START_URL } from "./constants";

/**
 * Registration is a `/app` concern, never a site-wide one: the landing, the
 * panel and the invitation pages render no registrar and must keep working as
 * plain web pages.
 */
export function shouldRegisterServiceWorker(pathname: string): boolean {
  return pathname === APP_START_URL || pathname.startsWith(APP_SCOPE);
}
