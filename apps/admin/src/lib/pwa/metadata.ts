import type { Metadata, Viewport } from "next";
import tokens from "../../../tokens.json";
import { APP_NAME } from "@/lib/brand";
import {
  APPLE_TOUCH_ICON,
  APP_ICON_192,
  APP_ICON_512,
  APP_MANIFEST_PATH,
} from "./constants";

/**
 * Metadata declared only by the `/app` layout. Next resolves `manifest` into
 * `<link rel="manifest">`, and the `other` entry emits the legacy Apple
 * `apple-mobile-web-app-capable` meta that Next's `appleWebApp` helper does not
 * produce (it only writes `mobile-web-app-capable`).
 */
export function appMetadata(): Metadata {
  return {
    title: APP_NAME,
    description: `${APP_NAME} — your family app`,
    manifest: APP_MANIFEST_PATH,
    robots: { index: false, follow: false },
    appleWebApp: {
      capable: true,
      title: APP_NAME,
      statusBarStyle: "black-translucent",
    },
    other: { "apple-mobile-web-app-capable": "yes" },
    icons: {
      icon: [
        { url: APP_ICON_192, sizes: "192x192", type: "image/png" },
        { url: APP_ICON_512, sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: APPLE_TOUCH_ICON, sizes: "180x180", type: "image/png" }],
    },
  };
}

/**
 * `viewport-fit=cover` enables `env(safe-area-inset-*)`; the theme color
 * follows the OS scheme with the same brand token as the manifest.
 */
export function appViewport(): Viewport {
  return {
    viewportFit: "cover",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: tokens.light.brand },
      { media: "(prefers-color-scheme: dark)", color: tokens.dark.brand },
    ],
  };
}
