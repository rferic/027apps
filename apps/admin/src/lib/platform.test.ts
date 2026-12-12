import { describe, expect, it } from "vitest";
import { isStandalone, landingRoute, shouldShowInstallGuide } from "./platform";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15";

describe("landingRoute", () => {
  it("sends Android to the app, never to the web", () => {
    expect(landingRoute(ANDROID)).toBe("android");
  });

  it("keeps the landing for iOS, session or not", () => {
    // `/` is the public site: a signed-in member must still see it, and opens
    // the web client from the hero when they want it.
    expect(landingRoute(IPHONE)).toBe("ios");
  });

  it("leaves the desktop on the landing", () => {
    expect(landingRoute(MAC)).toBe("desktop");
    expect(landingRoute(null)).toBe("desktop");
  });
});

describe("isStandalone", () => {
  it("detects the installed app through the media query or Navigator", () => {
    expect(isStandalone({ displayModeStandalone: true })).toBe(true);
    expect(isStandalone({ displayModeStandalone: false, navigatorStandalone: true })).toBe(true);
  });

  it("stays false inside a normal browser tab", () => {
    expect(isStandalone({ displayModeStandalone: false })).toBe(false);
    expect(isStandalone({ displayModeStandalone: false, navigatorStandalone: false })).toBe(false);
    expect(isStandalone({ displayModeStandalone: false, navigatorStandalone: null })).toBe(false);
  });
});

describe("shouldShowInstallGuide", () => {
  it("shows the Safari guide on iOS outside the installed app", () => {
    expect(shouldShowInstallGuide({ userAgent: IPHONE, standalone: false })).toBe(true);
  });

  it("hides it once the app is installed", () => {
    expect(shouldShowInstallGuide({ userAgent: IPHONE, standalone: true })).toBe(false);
  });

  it("never offers Safari steps to Android or desktop", () => {
    expect(shouldShowInstallGuide({ userAgent: ANDROID, standalone: false })).toBe(false);
    expect(shouldShowInstallGuide({ userAgent: MAC, standalone: false })).toBe(false);
  });
});
