/**
 * The PWA is confined to `/app`. These constants are the single source for the
 * scope, the start URL and the two routes the shell serves, so the manifest,
 * the service worker and the registrar cannot drift apart.
 */
export const APP_START_URL = "/app";
/**
 * The scope has no trailing slash, and that is deliberate: the app is served at
 * `/app` (the canonical route) and Next redirects `/app/` to it with a 308. A
 * `/app/` scope would leave the page the owner opens outside the worker's
 * control, so the worker could not answer the installed app's start URL. With
 * `/app` the canonical URL and the start URL below are both inside the scope.
 */
export const APP_SCOPE = "/app";
/**
 * The manifest `start_url` is the page itself, with no redirect: the installed
 * app opens at `/app`, inside `scope`, and the worker controls it from the
 * first navigation.
 */
export const APP_MANIFEST_START_URL = APP_START_URL;
export const APP_MANIFEST_PATH = "/app/manifest.webmanifest";
export const APP_SERVICE_WORKER_PATH = "/app/sw.js";
export const APP_OFFLINE_PATH = "/app/offline";
export const APP_ICON_192 = "/icons/icon-192.png";
export const APP_ICON_512 = "/icons/icon-512.png";
export const APPLE_TOUCH_ICON = "/icons/apple-touch-icon.png";
