import type { Locale } from "@027apps/i18n/types.js";
import tokens from "../../../tokens.json";
import { APP_NAME } from "@/lib/brand";
import {
  APP_ICON_192,
  APP_ICON_512,
  APP_MANIFEST_START_URL,
  APP_SCOPE,
} from "./constants";

/** Served as `application/manifest+json`, the type the spec defines. */
export const MANIFEST_CONTENT_TYPE = "application/manifest+json; charset=utf-8";

export interface AppManifestIcon {
  src: string;
  sizes: string;
  type: "image/png";
  purpose: "any";
}

/**
 * The installable manifest of the web app. It is confined to `/app` by
 * `scope` and `id`, and `start_url` is that same canonical URL: no redirect,
 * so the installed app launches inside the scope the worker controls. `lang`
 * follows the request so the install dialog uses the language the visitor
 * already chose.
 *
 * Colors come from `apps/admin/tokens.json` (the mirror of the semantic
 * tokens): the identity green for `theme_color` and the page background for
 * `background_color`. No new colors are introduced here.
 */
export interface AppManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  scope: string;
  start_url: string;
  display: "standalone";
  theme_color: string;
  background_color: string;
  icons: AppManifestIcon[];
}

export function appManifest(locale: Locale): AppManifest {
  return {
    id: APP_SCOPE,
    name: APP_NAME,
    short_name: APP_NAME,
    description: `${APP_NAME} — your family app`,
    lang: locale,
    scope: APP_SCOPE,
    start_url: APP_MANIFEST_START_URL,
    display: "standalone",
    theme_color: tokens.light.brand,
    background_color: tokens.light.background,
    icons: [
      { src: APP_ICON_192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: APP_ICON_512, sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
