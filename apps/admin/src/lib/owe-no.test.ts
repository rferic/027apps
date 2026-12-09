import { describe, expect, it } from "vitest";
import { canonicalOweRoute } from "./owe-no";

/**
 * The rewrite in `next.config.ts` keeps `/api/v1/owe-no` working, but the route
 * handler still sees the URL the client called. The door keys the rate limit on
 * that route, so the alias has to be normalized: alternating the two paths must
 * not double a client's budget.
 */
describe("canonicalOweRoute", () => {
  it("maps the deprecated /api/v1/owe-no alias onto the public /api/v1/oweno route", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    const canonical = canonicalOweRoute(
      new Request(`http://localhost/api/v1/oweno/groups/${id}/movements`),
    );
    const alias = canonicalOweRoute(
      new Request(`http://localhost/api/v1/owe-no/groups/${id}/movements`),
    );

    expect(alias).toBe(canonical);
    expect(canonical).toBe("GET /api/v1/oweno/groups/:id/movements");
  });

  it("keeps the method in the key, so a read never spends a write's budget", () => {
    expect(
      canonicalOweRoute(new Request("http://localhost/api/v1/owe-no/groups", { method: "POST" })),
    ).toBe("POST /api/v1/oweno/groups");
  });

  it("leaves every other route untouched", () => {
    expect(canonicalOweRoute(new Request("http://localhost/api/v1/oweno/groups"))).toBe(
      "GET /api/v1/oweno/groups",
    );
    // The prefix must end at a segment boundary: a similar path is not the alias.
    expect(canonicalOweRoute(new Request("http://localhost/api/v1/owe-noise"))).toBe(
      "GET /api/v1/owe-noise",
    );
  });
});
