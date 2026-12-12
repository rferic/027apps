import { describe, expect, it } from "vitest";
import { isStandalone, landingPlatform, shouldShowInstallGuide } from "./platform";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15";

describe("landingPlatform", () => {
  it("classifies Android, iPhone and desktop from the user agent only", () => {
    expect(landingPlatform(ANDROID)).toBe("android");
    expect(landingPlatform(IPHONE)).toBe("ios");
    expect(landingPlatform(MAC)).toBe("desktop");
    expect(landingPlatform(null)).toBe("desktop");
  });

  it("has no app destination: / is the public landing on every platform", () => {
    // The platform only picks the call to action; it never decides to send the
    // visitor to the app. `/app` is opened explicitly from the landing.
    for (const userAgent of [ANDROID, IPHONE, MAC, null]) {
      expect(landingPlatform(userAgent)).not.toBe("app");
    }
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
