import { describe, expect, it } from "vitest";
import { GET as getManifest } from "@/app/app/manifest.webmanifest/route";
import { GET as getWorker } from "@/app/app/sw.js/route";
import { isPublicPath } from "@/lib/public-paths";
import {
  APP_MANIFEST_PATH,
  APP_MANIFEST_START_URL,
  APP_SCOPE,
  APP_SERVICE_WORKER_PATH,
  APP_START_URL,
} from "./constants";
import { appManifest } from "./manifest";
import { shouldRegisterServiceWorker } from "./register";
import { serviceWorkerSource } from "./service-worker";

/**
 * The manifest requirements an install needs (name/short_name, start_url,
 * display, 192 and 512 icons), plus the invariant the browser does not tell
 * you when it breaks: the worker must control the manifest's `start_url`, or
 * the installed app runs outside the shell. iOS reads this same manifest when
 * Safari adds the app to the Home screen.
 */

function isWithinScope(pathname: string, scope: string): boolean {
  return pathname === scope || pathname.startsWith(`${scope}/`);
}

/** Runs the generated worker and answers whether a navigation is handled. */
function navigationHandler(): (path: string) => boolean {
  const listeners = new Map<string, ((event: Record<string, unknown>) => void)[]>();
  const self = {
    location: { origin: "https://027apps.test" },
    clients: { claim: async () => undefined },
    skipWaiting: () => undefined,
    addEventListener(type: string, listener: (event: Record<string, unknown>) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
  };
  const caches = {
    open: async () => ({ put: async () => undefined, match: async () => undefined }),
    keys: async () => [],
    delete: async () => true,
  };

  const run = new Function("self", "caches", "fetch", "Response", serviceWorkerSource());
  run(self, caches, async () => new Response("network"), Response);

  return (path: string) => {
    let handled = false;
    const event = {
      request: {
        method: "GET",
        mode: "navigate",
        url: `https://027apps.test${path}`,
        headers: new Headers(),
      },
      respondWith(promise: Promise<unknown>) {
        handled = true;
        void promise.catch(() => undefined);
      },
    };
    for (const listener of listeners.get("fetch") ?? []) listener(event);
    return handled;
  };
}

describe("installable web app", () => {
  const manifest = appManifest("en");

  it("meets the manifest requirements an install needs", () => {
    expect(manifest.name || manifest.short_name).toBeTruthy();
    expect(manifest.start_url).toBe(APP_MANIFEST_START_URL);
    expect(["standalone", "fullscreen", "minimal-ui"]).toContain(manifest.display);
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });

  it("declares a start_url and id inside the scope it advertises", () => {
    expect(isWithinScope(manifest.start_url, APP_SCOPE)).toBe(true);
    expect(isWithinScope(manifest.id, APP_SCOPE)).toBe(true);
    // `/app` is the page Next serves; `/app/` is a 308 to it.
    expect(manifest.start_url).toBe(APP_START_URL);
    expect(APP_START_URL.endsWith("/")).toBe(false);
  });

  it("serves the manifest and the worker without a session", () => {
    expect(isPublicPath(APP_MANIFEST_PATH)).toBe(true);
    expect(isPublicPath(APP_SERVICE_WORKER_PATH)).toBe(true);
  });

  it("grants the worker exactly the scope the registrar requests", () => {
    expect(getWorker().headers.get("service-worker-allowed")).toBe(APP_SCOPE);
    expect(shouldRegisterServiceWorker(APP_START_URL)).toBe(true);
    expect(isWithinScope(APP_START_URL, APP_SCOPE)).toBe(true);
  });

  it("lets the worker handle the installed app's start_url", () => {
    const handles = navigationHandler();

    expect(handles(APP_MANIFEST_START_URL)).toBe(true);
    expect(handles("/app/settings")).toBe(true);
    // The scope has no trailing slash: `/application` is not the app.
    expect(handles("/application")).toBe(false);
    expect(handles("/panel")).toBe(false);
  });

  it("answers the manifest as manifest+json", async () => {
    const response = await getManifest(
      new Request("https://027apps.test/app/manifest.webmanifest"),
    );

    expect(response.headers.get("content-type")).toBe("application/manifest+json; charset=utf-8");
  });
});
