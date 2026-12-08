import { describe, expect, it } from "vitest";
import { isSupersededAppRegistration, shouldRegisterServiceWorker } from "./register";

describe("shouldRegisterServiceWorker", () => {
  it.each(["/app", "/app/", "/app/settings", "/app/offline"])(
    "registers under /app at %s",
    (pathname) => {
      expect(shouldRegisterServiceWorker(pathname)).toBe(true);
    },
  );

  it.each([
    "/",
    "/self-host",
    "/panel",
    "/panel/settings",
    "/invite/027_inv_abc",
    "/login",
    "/application",
    "/app-panel",
  ])("does not register outside /app at %s", (pathname) => {
    expect(shouldRegisterServiceWorker(pathname)).toBe(false);
  });
});

const ORIGIN = "https://027apps.test";
const WORKER = `${ORIGIN}/app/sw.js`;

function registration(scope: string, scriptUrl: string | null = WORKER) {
  return {
    scope,
    scriptUrls: [scriptUrl],
    origin: ORIGIN,
    appScope: "/app",
    serviceWorkerPath: "/app/sw.js",
  };
}

describe("isSupersededAppRegistration", () => {
  it("keeps the current /app registration", () => {
    expect(isSupersededAppRegistration(registration(`${ORIGIN}/app`))).toBe(false);
  });

  it("drops the old /app/ registration that would shadow the new scope", () => {
    expect(isSupersededAppRegistration(registration(`${ORIGIN}/app/`))).toBe(true);
  });

  it("ignores registrations of other workers", () => {
    expect(
      isSupersededAppRegistration(
        registration(`${ORIGIN}/app/`, `${ORIGIN}/something-else/sw.js`),
      ),
    ).toBe(false);
    expect(isSupersededAppRegistration(registration(`${ORIGIN}/panel`, null))).toBe(false);
  });
});
