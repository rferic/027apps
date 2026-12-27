import { describe, expect, it, vi } from "vitest";
import {
  isStaticAssetCacheable,
  serviceWorkerSource,
  SHELL_CACHE_PREFIX,
  SHELL_CACHE_VERSION,
  SHELL_PRECACHE_PATHS,
  shellCacheName,
} from "./service-worker";

const ORIGIN = "https://027apps.test";

interface StoredResponse {
  url: string;
  ok: boolean;
  status: number;
  type: string;
  redirected: boolean;
  clone(): StoredResponse;
  text(): Promise<string>;
}

function makeResponse(url: string, init: Partial<StoredResponse> = {}): StoredResponse {
  const response: StoredResponse = {
    url,
    ok: true,
    status: 200,
    type: "basic",
    redirected: false,
    clone: () => response,
    text: async () => `body:${url}`,
    ...init,
  };
  return response;
}

function makeRequest(
  path: string,
  mode: string,
  headers: Record<string, string> = {},
): { method: string; mode: string; url: string; headers: Headers } {
  return { method: "GET", mode, url: `${ORIGIN}${path}`, headers: new Headers(headers) };
}

interface StoredCache {
  put(request: unknown, response: StoredResponse): Promise<void>;
  match(request: unknown): Promise<StoredResponse | undefined>;
}

function keyOf(request: unknown): string {
  return typeof request === "string" ? request : (request as { url: string }).url;
}

function makeCache(stores: Map<string, StoredResponse>): StoredCache {
  return {
    async put(request, response) {
      stores.set(keyOf(request), response);
    },
    async match(request) {
      return stores.get(keyOf(request));
    },
  };
}

function makeCacheStorage(): {
  caches: {
    open(name: string): Promise<StoredCache>;
    keys(): Promise<string[]>;
    delete(name: string): Promise<boolean>;
  };
  stores: Map<string, Map<string, StoredResponse>>;
} {
  const stores = new Map<string, Map<string, StoredResponse>>();
  const storeFor = (name: string) => {
    let store = stores.get(name);
    if (!store) {
      store = new Map();
      stores.set(name, store);
    }
    return store;
  };
  return {
    stores,
    caches: {
      async open(name) {
        return makeCache(storeFor(name));
      },
      async keys() {
        return [...stores.keys()];
      },
      async delete(name) {
        return stores.delete(name);
      },
    },
  };
}

type Listener = (event: Record<string, unknown>) => void;

function loadWorker(fetchImpl: (request: unknown) => Promise<StoredResponse>) {
  const listeners = new Map<string, Listener[]>();
  const { caches, stores } = makeCacheStorage();
  const self = {
    location: { origin: ORIGIN },
    navigator: { language: "en" },
    registration: { showNotification: vi.fn(async () => undefined) },
    clients: {
      claim: vi.fn(async () => undefined),
      matchAll: vi.fn(async () => [] as Record<string, unknown>[]),
      openWindow: vi.fn(async () => ({})),
    },
    skipWaiting: vi.fn(),
    addEventListener(type: string, listener: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
  };

  const run = new Function("self", "caches", "fetch", "Response", serviceWorkerSource());
  run(self, caches, fetchImpl, Response);

  return { self, caches, stores, listeners };
}

function dispatch(
  worker: ReturnType<typeof loadWorker>,
  type: string,
  event: Record<string, unknown>,
): void {
  for (const listener of worker.listeners.get(type) ?? []) listener(event);
}

function eventFor(request?: unknown) {
  const waits: Promise<unknown>[] = [];
  const responses: Promise<unknown>[] = [];
  return {
    request,
    waits,
    responses,
    waitUntil(promise: Promise<unknown>) {
      waits.push(promise);
    },
    respondWith(promise: Promise<unknown>) {
      responses.push(promise);
    },
  };
}

function cachedKeys(worker: ReturnType<typeof loadWorker>): string[] {
  return [...(worker.stores.get(shellCacheName())?.keys() ?? [])];
}

describe("shell cache", () => {
  it("is versioned", () => {
    expect(shellCacheName()).toBe(`${SHELL_CACHE_PREFIX}${SHELL_CACHE_VERSION}`);
    expect(shellCacheName("v9")).not.toBe(shellCacheName());
  });

  it("precaches only the public offline page and the install icons", () => {
    expect(SHELL_PRECACHE_PATHS).toContain("/app/offline");
    expect(SHELL_PRECACHE_PATHS).not.toContain("/app");
    for (const path of SHELL_PRECACHE_PATHS) {
      expect(path.startsWith("/api")).toBe(false);
      expect(path.startsWith("/panel")).toBe(false);
      expect(path.startsWith("/invite")).toBe(false);
    }
  });
});

describe("isStaticAssetCacheable", () => {
  it.each([
    "/_next/static/chunks/main.js",
    "/_next/static/css/app.css",
    "/icons/icon-192.png",
    "/brand/mark.svg",
  ])("caches the hashed asset at %s", (pathname) => {
    expect(isStaticAssetCacheable(pathname)).toBe(true);
  });

  it.each([
    "/app",
    "/app/",
    "/app/settings",
    "/app/offline",
    "/",
    "/api/v1/me",
    "/panel/members",
    "/invite/027_inv_abc",
    "/login",
  ])("never caches %s", (pathname) => {
    expect(isStaticAssetCacheable(pathname)).toBe(false);
  });
});

describe("generated worker", () => {
  it("precaches the offline page, never the app document", async () => {
    const worker = loadWorker(async (path) => makeResponse(`${ORIGIN}${String(path)}`));
    const event = eventFor();
    dispatch(worker, "install", event);
    await Promise.all(event.waits);

    const keys = cachedKeys(worker);
    expect(keys).toContain("/app/offline");
    expect(keys).toContain("/icons/icon-192.png");
    expect(keys).not.toContain("/app");
  });

  it("serves a navigation from the network and stores no document", async () => {
    const document = makeResponse(`${ORIGIN}/app`);
    const fetchMock = vi.fn(async () => document);
    const worker = loadWorker(fetchMock);

    const event = eventFor(makeRequest("/app", "navigate"));
    dispatch(worker, "fetch", event);

    await expect(event.responses[0]).resolves.toBe(document);
    expect(cachedKeys(worker)).toEqual([]);
  });

  it("falls back to the offline page when the navigation has no network", async () => {
    const offline = makeResponse(`${ORIGIN}/app/offline`);
    const worker = loadWorker(async (request) => {
      if (request === "/app/offline") return offline;
      throw new TypeError("offline");
    });

    const install = eventFor();
    dispatch(worker, "install", install);
    await Promise.all(install.waits);

    const event = eventFor(makeRequest("/app", "navigate"));
    dispatch(worker, "fetch", event);

    await expect(event.responses[0]).resolves.toBe(offline);
  });

  it("caches a hashed static asset and serves the cached copy next time", async () => {
    const asset = makeResponse(`${ORIGIN}/_next/static/chunks/main.js`);
    const fetchMock = vi.fn(async () => asset);
    const worker = loadWorker(fetchMock);

    const first = eventFor(makeRequest("/_next/static/chunks/main.js", "cors"));
    dispatch(worker, "fetch", first);
    await expect(first.responses[0]).resolves.toBe(asset);

    const second = eventFor(makeRequest("/_next/static/chunks/main.js", "cors"));
    dispatch(worker, "fetch", second);
    await expect(second.responses[0]).resolves.toBe(asset);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the RSC query", makeRequest("/app?_rsc=abc", "cors")],
    ["the RSC header", makeRequest("/_next/static/chunks/main.js", "cors", { RSC: "1" })],
  ])("passes %s straight through without caching", async (_label, request) => {
    const fetchMock = vi.fn();
    const worker = loadWorker(fetchMock);

    const event = eventFor(request);
    dispatch(worker, "fetch", event);

    expect(event.responses).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not store a redirected response under the original URL", async () => {
    const followed = makeResponse(`${ORIGIN}/_next/static/chunks/login.js`, {
      url: `${ORIGIN}/login`,
      redirected: true,
    });
    const worker = loadWorker(async () => followed);

    const event = eventFor(makeRequest("/_next/static/chunks/login.js", "cors"));
    dispatch(worker, "fetch", event);

    await expect(event.responses[0]).resolves.toBe(followed);
    expect(cachedKeys(worker)).toEqual([]);
  });

  it("shows a notification for a push event with the localized copy", async () => {
    const worker = loadWorker(async () => makeResponse(`${ORIGIN}/unused`));
    const event = Object.assign(eventFor(), {
      data: {
        json: () => ({
          key: "push.dates_reminder",
          module: "dates",
          resource_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          title: "Dentist",
          value: "1",
          unit: "days",
        }),
      },
    });

    dispatch(worker, "push", event);
    await Promise.all(event.waits);

    expect(worker.self.registration.showNotification).toHaveBeenCalledWith(
      "Dates",
      expect.objectContaining({
        body: "Dentist — in 1 day",
        data: expect.objectContaining({ key: "push.dates_reminder" }),
      }),
    );
  });

  it("opens the resource route named by a clicked notification, not the home screen", async () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const worker = loadWorker(async () => makeResponse(`${ORIGIN}/unused`));
    const event = eventFor();
    const notification = {
      close: vi.fn(),
      data: { key: "push.todo_task_created", module: "todo", task_id: id, target: "cw" },
    };
    Object.assign(event, { notification });

    dispatch(worker, "notificationclick", event);
    await Promise.all(event.waits);

    expect(notification.close).toHaveBeenCalledTimes(1);
    expect(worker.self.clients.openWindow).toHaveBeenCalledWith(`/app/todo/${id}`);
    expect(worker.self.clients.openWindow).not.toHaveBeenCalledWith("/app");
  });

  it("reuses an open app window and navigates it to the clicked resource", async () => {
    const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const worker = loadWorker(async () => makeResponse(`${ORIGIN}/unused`));
    const client = {
      url: `${ORIGIN}/app/settings`,
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => undefined),
    };
    worker.self.clients.matchAll.mockResolvedValue([client]);
    const event = eventFor();
    Object.assign(event, {
      notification: {
        close: vi.fn(),
        data: { key: "push.owe_no_movement_created", module: "owe-no", target: id },
      },
    });

    dispatch(worker, "notificationclick", event);
    await Promise.all(event.waits);

    expect(client.focus).toHaveBeenCalledTimes(1);
    expect(client.navigate).toHaveBeenCalledWith(`/app/owe-no/${id}`);
    expect(worker.self.clients.openWindow).not.toHaveBeenCalled();
  });

  it("purges every cache on a PURGE_CACHES message", async () => {
    const worker = loadWorker(async () => makeResponse(`${ORIGIN}/unused`));
    const cache = await worker.caches.open(shellCacheName());
    await cache.put("/app", makeResponse(`${ORIGIN}/app`));
    await worker.caches.open("someone-elses-cache");

    const event = Object.assign(eventFor(), { data: { type: "PURGE_CACHES" } });
    dispatch(worker, "message", event);
    await Promise.all(event.waits);

    await expect(worker.caches.keys()).resolves.toEqual([]);
  });
});
