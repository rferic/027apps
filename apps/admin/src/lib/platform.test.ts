import { describe, expect, it } from "vitest";
import {
  hasSupabaseSessionCookie,
  isStandalone,
  landingRoute,
  shouldShowInstallGuide,
} from "./platform";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15";

describe("landingRoute", () => {
  it("sends Android to the app, never to the web", () => {
    expect(landingRoute(ANDROID, true)).toBe("android");
    expect(landingRoute(ANDROID, false)).toBe("android");
  });

  it("sends iOS with a session straight to /app", () => {
    expect(landingRoute(IPHONE, true)).toBe("app");
  });

  it("keeps the landing for iOS without a session", () => {
    expect(landingRoute(IPHONE, false)).toBe("ios");
  });

  it("leaves the desktop on the landing", () => {
    expect(landingRoute(MAC, true)).toBe("desktop");
    expect(landingRoute(MAC, false)).toBe("desktop");
    expect(landingRoute(null, true)).toBe("desktop");
  });
});

describe("hasSupabaseSessionCookie", () => {
  it("sees the session cookie Supabase writes, chunked included", () => {
    expect(hasSupabaseSessionCookie(["027_locale", "sb-project-auth-token.0"])).toBe(true);
    expect(hasSupabaseSessionCookie(["sb-project-auth-token"])).toBe(true);
  });

  it("ignores the preference cookies", () => {
    expect(hasSupabaseSessionCookie(["027_locale", "027_theme", "027_cookie_notice"])).toBe(false);
    expect(hasSupabaseSessionCookie([])).toBe(false);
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
