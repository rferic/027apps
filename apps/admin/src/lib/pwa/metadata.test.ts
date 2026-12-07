import { describe, expect, it } from "vitest";
import tokens from "../../../tokens.json";
import { APPLE_TOUCH_ICON, APP_ICON_192, APP_ICON_512, APP_MANIFEST_PATH } from "./constants";
import { appMetadata, appViewport } from "./metadata";

describe("appMetadata", () => {
  it("declares the /app manifest and the Apple standalone metas", () => {
    const metadata = appMetadata();

    expect(metadata.manifest).toBe(APP_MANIFEST_PATH);
    expect(metadata.manifest).toBe("/app/manifest.webmanifest");
    expect(metadata.appleWebApp).toEqual({
      capable: true,
      title: "027Apps",
      statusBarStyle: "black-translucent",
    });
    expect(metadata.other).toEqual({ "apple-mobile-web-app-capable": "yes" });
  });

  it("declares the install and touch icons", () => {
    expect(appMetadata().icons).toEqual({
      icon: [
        { url: APP_ICON_192, sizes: "192x192", type: "image/png" },
        { url: APP_ICON_512, sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: APPLE_TOUCH_ICON, sizes: "180x180", type: "image/png" }],
    });
  });

  it("stays out of search results like the panel", () => {
    expect(appMetadata().robots).toEqual({ index: false, follow: false });
  });
});

describe("appViewport", () => {
  it("covers the safe areas and follows the OS theme with token colors", () => {
    const viewport = appViewport();

    expect(viewport.viewportFit).toBe("cover");
    expect(viewport.themeColor).toEqual([
      { media: "(prefers-color-scheme: light)", color: tokens.light.brand },
      { media: "(prefers-color-scheme: dark)", color: tokens.dark.brand },
    ]);
  });
});
