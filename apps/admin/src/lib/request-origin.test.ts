import { afterEach, describe, expect, it } from "vitest";
import { originFromRequestHeaders, type HeaderStore } from "./request-origin";

function store(values: Record<string, string>): HeaderStore {
  return { get: (name) => values[name] ?? null };
}

const ENV = process.env.MCP_PUBLIC_URL;

afterEach(() => {
  if (ENV === undefined) delete process.env.MCP_PUBLIC_URL;
  else process.env.MCP_PUBLIC_URL = ENV;
});

describe("originFromRequestHeaders", () => {
  it("uses the host the browser asked for, so staging shows its own domain", () => {
    expect(
      originFromRequestHeaders(store({ host: "staging.027apps.test" })),
    ).toBe("https://staging.027apps.test");
  });

  it("follows a proxy's forwarded host and protocol", () => {
    expect(
      originFromRequestHeaders(
        store({
          host: "internal:3003",
          "x-forwarded-host": "family.example.com, internal:3003",
          "x-forwarded-proto": "http",
        }),
      ),
    ).toBe("http://family.example.com");
  });

  it("lets MCP_PUBLIC_URL override a proxy whose origin it does not report", () => {
    process.env.MCP_PUBLIC_URL = "https://mcp.example.com/";
    expect(originFromRequestHeaders(store({ host: "internal:3003" }))).toBe(
      "https://mcp.example.com",
    );
  });

  it("falls back to the configured site when the request carries no host", () => {
    expect(originFromRequestHeaders(store({}))).toBe("https://027apps.ericrf.com");
  });
});
