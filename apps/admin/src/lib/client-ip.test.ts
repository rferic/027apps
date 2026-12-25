import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "./client-ip";

function headers(values: Record<string, string>) {
  return new Headers(values);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("clientIp", () => {
  it("prefers the reverse-proxy x-real-ip off Vercel", () => {
    expect(
      clientIp(
        headers({
          "x-real-ip": "203.0.113.7",
          "x-vercel-forwarded-for": "198.51.100.9",
          "x-forwarded-for": "192.0.2.5",
        }),
      ),
    ).toBe("203.0.113.7");
  });

  it("prefers the platform-owned x-vercel-forwarded-for on Vercel", () => {
    vi.stubEnv("VERCEL", "1");

    expect(
      clientIp(
        headers({
          "x-real-ip": "203.0.113.7",
          "x-vercel-forwarded-for": "198.51.100.9, 10.0.0.1",
          "x-forwarded-for": "192.0.2.5",
        }),
      ),
    ).toBe("198.51.100.9");
  });

  it("falls back to the first x-forwarded-for entry and then unknown", () => {
    expect(clientIp(headers({ "x-forwarded-for": "198.51.100.3, 10.0.0.1" }))).toBe(
      "198.51.100.3",
    );
    expect(clientIp(headers({}))).toBe("unknown");
  });
});
