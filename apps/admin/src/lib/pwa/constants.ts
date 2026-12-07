/**
 * The PWA is confined to `/app`. These constants are the single source for the
 * scope, the start URL and the two routes the shell serves, so the manifest,
 * the service worker and the registrar cannot drift apart.
 */
export const APP_START_URL = "/app";
export const APP_SCOPE = "/app/";
/**
 * The manifest `start_url` must fall inside `scope`; `/app` itself does not
 * (`/app` is a prefix, not a member, of `/app/`). The trailing-slash form is
 * inside it and Next redirects it to the canonical `/app` route on launch.
 */
export const APP_MANIFEST_START_URL = `${APP_START_URL}/`;
export const APP_MANIFEST_PATH = "/app/manifest.webmanifest";
export const APP_SERVICE_WORKER_PATH = "/app/sw.js";
export const APP_OFFLINE_PATH = "/app/offline";
export const APP_ICON_192 = "/icons/icon-192.png";
export const APP_ICON_512 = "/icons/icon-512.png";
export const APPLE_TOUCH_ICON = "/icons/apple-touch-icon.png";
