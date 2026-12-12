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

vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));

vi.mock("@/lib/android-release", () => ({
  latestAndroidRelease: async () => ({ versionName: "0.16.9" }),
}));

vi.mock("@/components/landing/app-landing", () => ({
  AppLanding: ({ platform }: { platform: string }) => <div>landing:{platform}</div>,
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

describe("/ is the public landing for every platform and session", () => {
  for (const [label, userAgent, platform] of [
    ["Android", ANDROID, "android"],
    ["iPhone", IPHONE, "ios"],
    ["desktop", MAC, "desktop"],
  ] as const) {
    it(`renders the landing on ${label} without a session`, async () => {
      request.userAgent = userAgent;

      await expect(render()).resolves.toBe(`<div>landing:${platform}</div>`);
    });

    it(`renders the landing on ${label} with a session`, async () => {
      request.userAgent = userAgent;
      request.cookieNames = ["sb-project-auth-token"];

      // `/` never reads the session: a member sees the site too.
      await expect(render()).resolves.toBe(`<div>landing:${platform}</div>`);
    });
  }

  it("has no dedicated Android screen replacing the site", async () => {
    request.userAgent = ANDROID;
    request.cookieNames = ["sb-project-auth-token"];

    const html = await render();

    // The platform only chooses the call to action inside the landing.
    expect(html).toBe('<div>landing:android</div>');
  });
});
