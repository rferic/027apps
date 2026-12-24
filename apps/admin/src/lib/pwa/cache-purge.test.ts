import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PWA_SESSION_STORAGE_KEY,
  purgePwaCaches,
  syncPwaSessionUser,
} from "./cache-purge";

function fakeCaches(initial: string[]) {
  const stores = new Map(initial.map((key) => [key, new Map<string, unknown>()]));
  const cachesMock = {
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (key: string) => stores.delete(key)),
  };
  return { cachesMock, stores };
}

function fakeWindow(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    },
    values,
  };
}

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("purgePwaCaches", () => {
  it("empties the whole origin cache storage", async () => {
    const { cachesMock, stores } = fakeCaches(["027apps-app-shell-v2", "some-other-cache"]);
    vi.stubGlobal("caches", cachesMock);

    await purgePwaCaches();

    expect(stores.size).toBe(0);
    expect(cachesMock.delete).toHaveBeenCalledWith("some-other-cache");
  });
});

describe("syncPwaSessionUser", () => {
  it("drops the previous home document when the session ends", async () => {
    const { cachesMock, stores } = fakeCaches(["027apps-app-shell-v3"]);
    vi.stubGlobal("caches", cachesMock);
    vi.stubGlobal("window", fakeWindow({ [PWA_SESSION_STORAGE_KEY]: "user-1" }));

    await syncPwaSessionUser(null);

    expect(stores.size).toBe(0);
  });

  it("drops the cache when a different user signs in", async () => {
    const { cachesMock, stores } = fakeCaches(["027apps-app-shell-v3"]);
    vi.stubGlobal("caches", cachesMock);
    const browser = fakeWindow({ [PWA_SESSION_STORAGE_KEY]: "user-1" });
    vi.stubGlobal("window", browser);

    await syncPwaSessionUser("user-2");

    expect(stores.size).toBe(0);
    expect(browser.values.get(PWA_SESSION_STORAGE_KEY)).toBe("user-2");
  });

  it("keeps the cache when the same user keeps the session", async () => {
    const { cachesMock, stores } = fakeCaches(["027apps-app-shell-v3"]);
    vi.stubGlobal("caches", cachesMock);
    vi.stubGlobal("window", fakeWindow({ [PWA_SESSION_STORAGE_KEY]: "user-1" }));

    await syncPwaSessionUser("user-1");

    expect(stores.size).toBe(1);
    expect(cachesMock.delete).not.toHaveBeenCalled();
  });

  it("clears the previous user's financial drafts on account change (F-05)", async () => {
    const { cachesMock } = fakeCaches(["027apps-app-shell-v3"]);
    vi.stubGlobal("caches", cachesMock);
    vi.stubGlobal("window", fakeWindow({ [PWA_SESSION_STORAGE_KEY]: "user-1" }));
    const drafts = memoryStorage({
      "027apps:finances-review-draft:user-1:account-1": "{}",
      "027apps:finances-review-draft:user-2:account-1": "{}",
    });
    vi.stubGlobal("localStorage", drafts);

    await syncPwaSessionUser("user-2");

    expect(drafts.getItem("027apps:finances-review-draft:user-1:account-1")).toBeNull();
    expect(drafts.getItem("027apps:finances-review-draft:user-2:account-1")).toBe("{}");
  });
});
