import { describe, expect, it } from "vitest";
import { shouldRegisterServiceWorker } from "./register";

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
