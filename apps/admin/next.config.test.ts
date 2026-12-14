import { describe, expect, it } from "vitest";
import config from "./next.config";

/**
 * Access log and analytics aside, the token lives in the invite URL. An HTTP
 * header overrides the page's `<meta name="referrer">`, so the rule has to
 * exist here too, and it must come after the global one: the last match wins.
 */
describe("next.config headers", () => {
  it("sends no referrer and no indexing for the invitation page", async () => {
    const rules = await config.headers?.();

    expect(rules).toBeDefined();
    const global = rules?.find((rule) => rule.source === "/:path*");
    const invite = rules?.find((rule) => rule.source === "/invite/:token");

    expect(global?.headers.find((header) => header.key === "Referrer-Policy")?.value).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(invite?.headers).toEqual(
      expect.arrayContaining([
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ]),
    );
  });

  it("declares the invite rule after the global one so it wins", async () => {
    const rules = (await config.headers?.()) ?? [];
    const globalIndex = rules.findIndex((rule) => rule.source === "/:path*");
    const inviteIndex = rules.findIndex((rule) => rule.source === "/invite/:token");

    expect(globalIndex).toBeGreaterThanOrEqual(0);
    expect(inviteIndex).toBeGreaterThan(globalIndex);
  });

  it("denies camera, microphone and geolocation for every response", async () => {
    const rules = (await config.headers?.()) ?? [];
    const global = rules.find((rule) => rule.source === "/:path*");

    expect(global?.headers.find((header) => header.key === "Permissions-Policy")?.value).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });

  it("leaves HSTS to the platform", async () => {
    const rules = (await config.headers?.()) ?? [];

    expect(
      rules.flatMap((rule) => rule.headers).find((header) => header.key === "Strict-Transport-Security"),
    ).toBeUndefined();
  });
});

describe("next.config server actions", () => {
  it("keeps server actions at 1 MB: the CSV upload has its own route", () => {
    // Raising the cap lifted it for every action. The Splitwise CSV (up to
    // 2 MB) travels through `/app/api/owe-no/[id]/import` instead.
    expect(config.experimental?.serverActions?.bodySizeLimit).toBe("1mb");
  });
});

/**
 * NotNow's public API route is `/api/v1/notnow`; the Android app in production
 * still calls `/api/v1/todo`. The alias is a rewrite, not a redirect: a 308 on
 * a POST is not followed by Ktor and the write is lost. Deleting this entry
 * silently breaks every shipped client, so it has its own failing test.
 */
describe("next.config NotNow route alias", () => {
  it("rewrites the deprecated /api/v1/todo path to /api/v1/notnow", async () => {
    const rewrites = await config.rewrites?.();

    expect(Array.isArray(rewrites)).toBe(false);
    const beforeFiles = Array.isArray(rewrites) ? [] : (rewrites?.beforeFiles ?? []);
    const alias = beforeFiles.find((rule) => rule.source === "/api/v1/todo/:path*");

    expect(alias?.destination).toBe("/api/v1/notnow/:path*");
  });

  it("keeps the alias before the filesystem so no route can shadow it", async () => {
    const rewrites = await config.rewrites?.();
    const beforeFiles = Array.isArray(rewrites) ? [] : (rewrites?.beforeFiles ?? []);
    const afterFiles = Array.isArray(rewrites) ? rewrites : (rewrites?.afterFiles ?? []);
    const fallback = Array.isArray(rewrites) ? [] : (rewrites?.fallback ?? []);

    expect(beforeFiles.map((rule) => rule.source)).toContain("/api/v1/todo/:path*");
    expect([...afterFiles, ...fallback].map((rule) => rule.source)).not.toContain("/api/v1/todo/:path*");
  });

  it("never redirects the deprecated path: a 30x would break the app's writes", async () => {
    const redirects = (await config.redirects?.()) ?? [];

    expect(redirects.some((rule) => String(rule.source).startsWith("/api/v1/todo"))).toBe(false);
  });
});

/**
 * OweNo's public API route is `/api/v1/oweno`; the Android app in production
 * still calls `/api/v1/owe-no`. This alias is a rewrite, never a redirect: a
 * 308 on a POST is not followed by Ktor and the write is lost. Deleting this
 * entry silently breaks every shipped client, so it has its own failing test.
 */
describe("next.config OweNo route alias", () => {
  it("rewrites the deprecated /api/v1/owe-no path to /api/v1/oweno", async () => {
    const rewrites = await config.rewrites?.();

    expect(Array.isArray(rewrites)).toBe(false);
    const beforeFiles = Array.isArray(rewrites) ? [] : (rewrites?.beforeFiles ?? []);
    const alias = beforeFiles.find((rule) => rule.source === "/api/v1/owe-no/:path*");

    expect(alias?.destination).toBe("/api/v1/oweno/:path*");
  });

  it("keeps the alias before the filesystem so no route can shadow it", async () => {
    const rewrites = await config.rewrites?.();
    const beforeFiles = Array.isArray(rewrites) ? [] : (rewrites?.beforeFiles ?? []);
    const afterFiles = Array.isArray(rewrites) ? rewrites : (rewrites?.afterFiles ?? []);
    const fallback = Array.isArray(rewrites) ? [] : (rewrites?.fallback ?? []);

    expect(beforeFiles.map((rule) => rule.source)).toContain("/api/v1/owe-no/:path*");
    expect([...afterFiles, ...fallback].map((rule) => rule.source)).not.toContain(
      "/api/v1/owe-no/:path*",
    );
  });

  it("never redirects the deprecated path: a 30x would break the app's writes", async () => {
    const redirects = (await config.redirects?.()) ?? [];

    expect(redirects.some((rule) => String(rule.source).startsWith("/api/v1/owe-no"))).toBe(false);
  });
});

/**
 * The installer reads module files with `readFile`, so the tracer cannot see
 * them: a missing pattern is a runtime 500 nobody catches until an install
 * fails. `docs.readme` lives at the package root, which the first list forgot.
 */
describe("next.config module tracing", () => {
  it("ships every file a module reads at install time", () => {
    const includes = config.outputFileTracingIncludes?.["/*"] ?? [];

    expect(includes).toEqual(
      expect.arrayContaining([
        "../../packages/*/manifest.json",
        "../../packages/*/package.json",
        "../../packages/*/README.md",
        "../../packages/*/sql/**/*",
        "../../packages/*/docs/**/*",
        "../../packages/*/locales/**/*",
        "../../packages/*/assets/**/*",
        "../../packages/*/admin/**/*",
      ]),
    );
  });
});

describe("next.config static prototype route", () => {
  it("serves the clickable finances prototype at its directory URL", async () => {
    const rewrites = await config.rewrites?.();
    const beforeFiles = Array.isArray(rewrites) ? [] : (rewrites?.beforeFiles ?? []);
    const rule = beforeFiles.find((entry) => entry.source === "/mockups/finanzas");

    expect(rule?.destination).toBe("/mockups/finanzas/index.html");
  });
});
