import { describe, expect, it } from "vitest";
import tokens from "../../../tokens.json";
import { appManifest } from "./manifest";
import {
  APP_ICON_192,
  APP_ICON_512,
  APP_MANIFEST_START_URL,
  APP_SCOPE,
} from "./constants";

describe("appManifest", () => {
  const manifest = appManifest("es");

  it("is confined to /app without a redirecting start_url", () => {
    expect(manifest.scope).toBe(APP_SCOPE);
    expect(manifest.scope).toBe("/app");
    expect(manifest.start_url).toBe(APP_MANIFEST_START_URL);
    // The canonical page itself, not `/app/`, which Next answers with a 308.
    expect(manifest.start_url).toBe("/app");
    expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
    expect(manifest.id).toBe("/app");
    expect(manifest.display).toBe("standalone");
  });

  it("speaks the language of the request", () => {
    expect(manifest.lang).toBe("es");
    expect(appManifest("de").lang).toBe("de");
  });

  it("takes its colors from the admin tokens", () => {
    expect(manifest.theme_color).toBe(tokens.light.brand);
    expect(manifest.background_color).toBe(tokens.light.background);
  });

  it("declares the install icons", () => {
    expect(manifest.icons).toEqual([
      { src: APP_ICON_192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: APP_ICON_512, sizes: "512x512", type: "image/png", purpose: "any" },
    ]);
    expect(manifest.name).toBe("027Apps");
    expect(manifest.short_name).toBe("027Apps");
  });
});
