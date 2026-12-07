import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const request = { userAgent: null as string | null, cookieNames: [] as string[] };

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) => (name === "user-agent" ? request.userAgent : null),
  }),
  cookies: async () => ({
    getAll: () => request.cookieNames.map((name) => ({ name, value: "x" })),
  }),
}));

vi.mock("next/server", () => ({ connection: async () => undefined }));

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  },
}));

vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));

vi.mock("@/lib/android-release", () => ({
  latestAndroidRelease: async () => ({ versionName: "0.16.9" }),
}));

vi.mock("@/components/landing/app-landing", () => ({
  AppLanding: ({ platform }: { platform: string }) => <div>landing:{platform}</div>,
}));

vi.mock("@/components/landing/android-entry", () => ({
  AndroidEntry: () => <div>android-entry</div>,
}));

import LandingPage from "./page";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8)";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)";

async function render(): Promise<string> {
  return renderToStaticMarkup(await LandingPage());
}

beforeEach(() => {
  request.userAgent = null;
  request.cookieNames = [];
});

describe("/ by platform", () => {
  it("gives Android the app, never the web", async () => {
    request.userAgent = ANDROID;

    const html = await render();

    expect(html).toContain("android-entry");
    expect(html).not.toContain("landing:");
  });

  it("runs Android to the app even with a session", async () => {
    request.userAgent = ANDROID;
    request.cookieNames = ["sb-project-auth-token"];

    await expect(render()).resolves.toContain("android-entry");
  });

  it("sends iOS with a session straight to /app", async () => {
    request.userAgent = IPHONE;
    request.cookieNames = ["sb-project-auth-token"];

    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/app");
  });

  it("keeps the landing and its entry for iOS without a session", async () => {
    request.userAgent = IPHONE;
    request.cookieNames = ["027_locale"];

    await expect(render()).resolves.toContain("landing:ios");
  });

  it("leaves the desktop on the landing, session or not", async () => {
    request.userAgent = MAC;

    await expect(render()).resolves.toContain("landing:desktop");

    request.cookieNames = ["sb-project-auth-token"];
    await expect(render()).resolves.toContain("landing:desktop");
  });
});
