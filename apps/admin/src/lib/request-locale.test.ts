import { beforeEach, describe, expect, it, vi } from "vitest";

const cookie = { current: undefined as string | undefined };
const acceptLanguage = { current: null as string | null };

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "027_locale" && cookie.current !== undefined ? { value: cookie.current } : undefined,
  }),
  headers: async () => ({
    get: (name: string) =>
      name.toLowerCase() === "accept-language" ? acceptLanguage.current : null,
  }),
}));

import { requestLocale } from "./request-locale";

beforeEach(() => {
  cookie.current = undefined;
  acceptLanguage.current = null;
});

describe("requestLocale", () => {
  it("prefers the saved cookie over Accept-Language", async () => {
    cookie.current = "es";
    acceptLanguage.current = "de-DE,de;q=0.9";

    await expect(requestLocale()).resolves.toBe("es");
  });

  it("uses Accept-Language when there is no cookie", async () => {
    acceptLanguage.current = "fr-CA,fr;q=0.9,en;q=0.8";

    await expect(requestLocale()).resolves.toBe("fr");
  });

  it("ignores an unsupported cookie and falls back to Accept-Language", async () => {
    cookie.current = "xx";
    acceptLanguage.current = "pt-BR,pt;q=0.9";

    await expect(requestLocale()).resolves.toBe("pt");
  });

  it("defaults to English with neither signal", async () => {
    await expect(requestLocale()).resolves.toBe("en");
  });
});
